// 모든 /api 요청 처리. 로컬 서버(server.js)와 Vercel 함수가 같은 함수를 쓸 수 있게 만들었다.
import { randomUUID } from 'node:crypto';
import * as store from './store.js';
import { ADMIN_CODE } from './config.js';
import { WINDOW, boothCode, makeToken, printCode, readToken, same, staffCode, studentPin, teacherPin } from './codes.js';
import { nickKey, nickProblem } from './nickname.js';

class Fail extends Error { constructor(status, message) { super(message); this.status = status; } }
const need = (ok, message, status = 400) => { if (!ok) throw new Fail(status, message); };
const text = (v, max, label, required = true) => {
  const s = String(v ?? '').trim();
  need(!required || s, `${label}을(를) 입력하세요.`);
  need(s.length <= max, `${label}은(는) ${max}자까지 쓸 수 있어요.`);
  return s;
};
const int = (v, min, max, label) => { const n = Number(v); need(Number.isInteger(n) && n >= min && n <= max, `${label} 값이 올바르지 않아요.`); return n; };
const onlyDigits = (v) => String(v ?? '').replace(/\D/g, '');

/* 전교생이 함께 보는 정보. 2초 동안 보관해서 한꺼번에 접속해도 DB를 매번 읽지 않는다.
   서버가 여러 대로 늘어나도 바뀐 내용은 늦어도 2초 안에 보인다. */
let shared = { at: 0, data: null };
const dirty = () => { shared.at = 0; };
function core() {
  if (Date.now() - shared.at < 2000) return shared.data;
  const data = Promise.all([store.settings(), store.booths(), store.acts(), store.rounds()]).then(([s, booths, all, rounds]) => {
    // 학생에게는 행운권에 필요한 스탬프 개수(goal)만 알려 준다. 추첨 순서와 당첨 여부는 보내지 않는다. 추첨하는 동안에는 바로 앞 공연까지 끝난 것으로 보인다(paused)
    const acts = all.filter((a) => a.kind !== 'raffle'), at = all.findIndex((a) => a.id === Number(s.currentAct ?? 0)), paused = all[at]?.kind === 'raffle';
    const currentAct = paused ? all.slice(0, at).findLast((a) => a.kind !== 'raffle')?.id ?? 0 : Number(s.currentAct ?? 0);
    // 복면가왕 차례가 되거나 첫 투표가 열리기 전에는 대진표를 보내지 않는다
    const begun = all.some((a) => a.kind === 'vote' && a.id === currentAct) || rounds.some((r) => r.status !== 'ready');
    return {
    allowPrint: s.allowPrint === '1', teacherIssue: Number(s.teacherIssue ?? 0), boothIds: booths.map((b) => b.id),
    body: {
      title: s.title ?? '학교 축제', date: s.date ?? '', notice: s.notice ?? '', currentAct, paused, stage: Number(s.stageRound ?? 0), sample: s.sample === '1', goal: Number(s.goal ?? 8),
      booths, acts: acts.map(({ draws, ...a }) => a), // 추첨 인원은 학생에게 보내지 않는다
      rounds: (begun ? rounds : []).map(({ teachers, ...r }) => ({ ...r, candidates: r.candidates.map(({ votes, ...c }) => (r.revealed ? { ...c, votes } : c)) })),
    } };
  });
  shared = { at: Date.now(), data };
  data.catch(dirty);
  return data;
}

const cookieOf = (req, name) => (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
const setCookie = (ctx, name, value, days = 3) => {
  const secure = ctx.req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  ctx.cookies.push(`${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${value ? days * 86400 : 0}${secure}`);
};
const clean = ({ issue, ...m }) => m;
const me = async (id) => clean(await store.me(id));
async function asStudent(ctx) {
  const t = readToken(cookieOf(ctx.req, 'fs_student'));
  const m = t?.role === 'student' && await store.me(t.sub);
  need(m && m.issue === t.issue, '먼저 로그인하세요.', 401);
  return clean(m);
}
/* 선생님 공통 아이디. 여러 명이 동시에 쓰므로 투표는 기기마다 한 번으로 센다. 기기 번호는 로그아웃해도 남아서
   같은 브라우저로 다시 들어와도 또 투표할 수 없다. 스탬프는 받지 않는다. */
const TEACHER = 'teacher';
// 관리자가 정한 비밀번호가 있으면 그것을, 없으면 비밀값에서 계산한 6자리를 쓴다
const teacherPinOf = (s) => s.teacherPin || teacherPin(Number(s.teacherIssue ?? 0));
const teacher = async (device) => ({ id: TEACHER, nick: '선생님', teacher: true, stamps: [], voted: await store.teacherVoted(device) });
async function asViewer(ctx) {
  const t = readToken(cookieOf(ctx.req, 'fs_student'));
  if (t?.role !== 'teacher') return { me: await asStudent(ctx) };
  need(t.issue === (await core()).teacherIssue, '선생님 비밀번호가 바뀌었어요. 다시 로그인하세요.', 401);
  return { me: await teacher(t.sub), device: t.sub };
}
const staffToken = (ctx) => readToken(cookieOf(ctx.req, 'fs_staff'));
async function asBooth(ctx) {
  const t = staffToken(ctx);
  need(t?.role === 'booth', '부스 담당자 코드로 로그인하세요.', 401);
  const b = (await core()).body.booths.find((x) => x.id === t.sub);
  need(b, '삭제된 부스예요.', 401);
  return b;
}
const goalOf = async () => Number((await store.settings()).goal ?? 8);
const asAdmin = (ctx) => need(staffToken(ctx)?.role === 'admin', '관리자 코드로 로그인하세요.', 401);
const ipOf = (req) => (process.env.VERCEL && req.headers['x-real-ip']) || req.socket?.remoteAddress || '?';
async function guard(key, max, rest) {
  const ms = await store.takeTry(key, max, rest);
  need(!ms, `여러 번 틀려서 잠시 막혔어요. ${ms > 90_000 ? `${Math.ceil(ms / 60_000)}분` : `${Math.ceil(ms / 1000)}초`} 뒤에 다시 해보세요.`, 429);
}
const words = (v) => v.split(/[\s,]+/).filter((w) => w.length > 1).map(nickKey);
const logoOf = (v) => {
  if (v === '' || v == null) return '';
  need(typeof v === 'string' && v.length <= 90_000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(v), '로고 그림이 올바르지 않거나 너무 커요.');
  return v;
};
const blockedWords = async () => words((await store.settings()).blocked ?? '');
async function saveNick(id, value) {
  const nick = String(value ?? '').trim().normalize('NFC');
  need(nick, '축제에서 쓸 닉네임을 정해 주세요.');
  const problem = nickProblem(nick, await blockedWords());
  need(!problem, problem);
  need(await store.setNick(id, nick, nickKey(nick)), '다른 학생이 이미 쓰는 닉네임이에요.', 409);
}

async function enterTeacher(ctx, id, pin) {
  // 아이디를 함께 쓰므로 틀린 횟수는 아이디가 아니라 접속한 곳마다 센다. 한 사람이 틀려도 모든 선생님이 막히지 않는다
  const key = `teacher:${ipOf(ctx.req)}`, s = await store.settings(), issue = Number(s.teacherIssue ?? 0);
  await guard(key, 30, 120_000);
  need(String(id ?? '').trim().toLowerCase() === TEACHER && same(onlyDigits(pin), teacherPinOf(s)), '아이디나 비밀번호가 맞지 않아요.', 401);
  await store.clearTries(key);
  const old = readToken(cookieOf(ctx.req, 'fs_device')), device = old?.role === 'device' ? old.sub : randomUUID();
  setCookie(ctx, 'fs_student', makeToken('teacher', device, issue));
  setCookie(ctx, 'fs_device', makeToken('device', device, 0, 30), 30);
  return teacher(device);
}

const routes = {
  // 로그인 전에는 축제 이름만 보인다. 공연 목록에 학생 이름이 있어 로그인한 사람에게만 내용을 보낸다.
  'GET hello': async () => ({ title: (await core()).body.title }),
  // 학교 로고는 공개 저장소에 두지 않고 관리자가 올린 그림을 DB에 둔다. 자주 바뀌지 않아 5분 동안 보관해도 된다.
  'GET logo': async (ctx) => { ctx.cache = 'public, max-age=300'; return { logo: (await store.settings()).logo ?? '' }; },
  'GET state': async (ctx) => { const { me: m } = await asViewer(ctx); return { ...(await core()).body, me: m }; },

  'POST login': async (ctx) => {
    const id = onlyDigits(ctx.body.id), pin = onlyDigits(ctx.body.pin), key = `login:${id}`;
    need(id && id.length <= 8, '학번을 입력하세요.');
    const s = await store.student(id);
    if (s) await guard(key, 5, 300_000); // 4자리라서 5번 틀리면 5분 쉰다
    need(s && same(pin, studentPin(id, s.issue)), '학번이나 비밀번호가 맞지 않아요.', 401);
    await store.clearTries(key);
    // 다시 로그인할 때 닉네임 칸을 비우면 전에 정한 닉네임을 그대로 쓴다
    if (String(ctx.body.nick ?? '').trim() || !s.nick) await saveNick(id, ctx.body.nick);
    setCookie(ctx, 'fs_student', makeToken('student', id, s.issue));
    return me(id);
  },
  'POST teacher-login': (ctx) => enterTeacher(ctx, ctx.body.id, ctx.body.pin),
  // 바로 들어가는 링크 /t/비밀번호. 서버가 로그인시키고 앱으로 보내므로 휴대폰에 예전 화면이 남아 있어도 된다
  'GET t': async (ctx) => {
    try { await enterTeacher(ctx, TEACHER, ctx.query.get('pin')); ctx.location = '/#teacher'; }
    catch (e) { if (![401, 429].includes(e.status)) throw e; ctx.location = e.status === 401 ? '/#teacher-old' : '/#teacher-wait'; }
    return {};
  },
  'POST nick': async (ctx) => { const { id } = await asStudent(ctx); await saveNick(id, ctx.body.nick); return me(id); },
  'POST logout': (ctx) => { setCookie(ctx, 'fs_student', ''); return {}; },

  'POST stamp': async (ctx) => {
    const { id: sid } = await asStudent(ctx), key = `stamp:${sid}`;
    const { boothIds, allowPrint } = await core();
    await guard(key, 10);
    const [a, b] = String(ctx.body.code ?? '').split('.');
    const code = onlyDigits(b ?? a), only = b === undefined ? null : Number(a);
    const booth = boothIds.find((id) => (only === null || id === only)
      && (same(code, boothCode(id)) || same(code, boothCode(id, Date.now(), 1)) || (allowPrint && same(code, printCode(id)))));
    need(booth, '코드가 맞지 않거나 시간이 지났어요. 부스 화면의 새 코드를 확인하세요.');
    const added = await store.addStamp(sid, booth);
    await store.clearTries(key);
    return { booth, added, me: await me(sid) };
  },
  'POST vote': async (ctx) => {
    const { me: m, device } = await asViewer(ctx);
    const out = await store.vote(device ?? m.id, int(ctx.body.round, 1, 1e9, '라운드'), int(ctx.body.candidate, 1, 1e9, '참가자'), !!device);
    need(out !== 'already', device ? '이 휴대폰으로는 이미 투표했어요.' : '이 라운드에는 이미 투표했어요.', 409);
    need(out !== 'closed', '지금은 투표 시간이 아니에요.', 409);
    need(out === 'ok', '참가자를 찾을 수 없어요.');
    return device ? teacher(device) : me(m.id);
  },

  /* 부스 담당자·관리자 */
  'POST staff/login': async (ctx) => {
    const code = onlyDigits(ctx.body.code), key = `staff:${ipOf(ctx.req)}`;
    await guard(key, 30);
    const admin = same(code, ADMIN_CODE), booth = !admin && (await core()).boothIds.find((id) => same(code, staffCode(id)));
    need(admin || booth, '운영 코드가 맞지 않아요.', 401);
    await store.clearTries(key);
    setCookie(ctx, 'fs_staff', admin ? makeToken('admin', 0) : makeToken('booth', booth));
    return { role: admin ? 'admin' : 'booth' };
  },
  'POST staff/logout': (ctx) => { setCookie(ctx, 'fs_staff', ''); return {}; },
  'GET staff': async (ctx) => {
    const { id, name, place, crowd, count } = await asBooth(ctx);
    return { id, name, place, crowd, count, code: boothCode(id), left: WINDOW - (Date.now() % WINDOW), window: WINDOW };
  },
  'POST staff/crowd': async (ctx) => { await store.setCrowd((await asBooth(ctx)).id, int(ctx.body.crowd, 0, 2, '혼잡도')); dirty(); return {}; },

  'GET admin': async (ctx) => {
    asAdmin(ctx);
    const settings = await store.settings();
    return {
      settings, teacher: { id: TEACHER, pin: teacherPinOf(settings) }, stats: { ...await store.stats(), entrants: await store.entrants(await goalOf()) }, winners: await store.winners(), acts: await store.acts(), rounds: await store.rounds(),
      booths: (await store.booths()).map((b) => ({ ...b, staffCode: staffCode(b.id), printCode: printCode(b.id) })),
    };
  },
  'POST admin/settings': async (ctx) => {
    asAdmin(ctx);
    const rules = {
      title: (v) => text(v, 30, '축제 이름'), date: (v) => text(v, 40, '날짜', false), notice: (v) => text(v, 120, '공지', false),
      goal: (v) => int(v, 1, 99, '스탬프 목표'), currentAct: (v) => int(v, 0, 1e9, '현재 공연'), allowPrint: (v) => (v ? '1' : '0'), blocked: (v) => text(v, 500, '금지할 말', false), logo: logoOf,
    };
    const done = Object.entries(ctx.body).filter(([k]) => Object.hasOwn(rules, k)).map(([k, v]) => [k, rules[k](v)]);
    for (const [k, v] of done) await store.setSetting(k, v);
    // 새로 금지한 말이 든 닉네임은 지워서 다시 정하게 한다
    const banned = 'blocked' in ctx.body ? await blockedWords() : null;
    if (banned) for (const x of await store.nicks()) if (nickProblem(x.nick, banned)) await store.clearNick(x.id);
    dirty(); return {};
  },
  'POST admin/booth': async (ctx) => {
    asAdmin(ctx);
    const b = ctx.body, zone = text(b.zone, 10, '구역');
    need(['g1', 'g2', 'etc'].includes(zone), '구역 값이 올바르지 않아요.');
    const col = int(b.col, 1, 12, '가로 위치'), span = int(b.span, 1, 12, '너비');
    need(col + span <= 13, '가로 위치와 너비가 지도를 벗어나요.');
    await store.saveBooth({
      id: b.id ? int(b.id, 1, 1e9, '부스') : 0, name: text(b.name, 20, '부스 이름'), short: text(b.short, 3, '도장 글자'), club: text(b.club, 30, '운영 동아리', false),
      place: text(b.place, 30, '장소'), about: text(b.about, 200, '소개', false), zone, row: int(b.row, 1, 6, '줄'), col, span,
    });
    dirty(); return {};
  },
  'POST admin/booth-delete': async (ctx) => { asAdmin(ctx); await store.deleteBooth(int(ctx.body.id, 1, 1e9, '부스')); dirty(); return {}; },
  'POST admin/stamps-clear': async (ctx) => { asAdmin(ctx); need(await store.clearStamps(int(ctx.body.booth, 1, 1e9, '부스'), int(ctx.body.count, 1, 5, '개수')), '스탬프 개수가 달라서 지우지 않았어요.', 409); dirty(); return {}; },
  'POST admin/act': async (ctx) => {
    asAdmin(ctx);
    const a = ctx.body, start = text(a.start, 5, '시작 시간', false), kind = text(a.kind, 10, '종류');
    need(!start || /^([01]\d|2[0-3]):[0-5]\d$/.test(start), '시작 시간은 13:30처럼 입력하세요.');
    need(['act', 'raffle', 'vote'].includes(kind), '종류 값이 올바르지 않아요.');
    await store.saveAct({
      id: a.id ? int(a.id, 1, 1e9, '공연') : 0, ord: int(a.ord, 0, 9999, '나오는 차례'), part: text(a.part, 10, '부', false), num: text(a.num, 5, '번호', false), kind, start,
      title: text(a.title, 40, '제목'), team: text(a.team, 40, '팀 정보', false), about: text(a.about, 200, '소개', false), draws: kind === 'raffle' ? int(a.draws, 1, 100, '뽑을 인원') : 0,
    });
    dirty(); return {};
  },
  'POST admin/act-delete': async (ctx) => { asAdmin(ctx); await store.deleteAct(int(ctx.body.id, 1, 1e9, '공연')); dirty(); return {}; },
  'POST admin/round': async (ctx) => {
    asAdmin(ctx);
    const candidates = String(ctx.body.candidates ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
      .map((l) => { const [name, ...rest] = l.split('|'); return { name: text(name, 20, '가면 이름'), note: text(rest.join('|'), 60, '참가자 소개', false) }; });
    need(candidates.length <= 10, '참가자는 10명까지 넣을 수 있어요.');
    const out = await store.saveRound({ id: ctx.body.id ? int(ctx.body.id, 1, 1e9, '라운드') : 0, title: text(ctx.body.title, 30, '라운드 이름'), candidates });
    need(out !== 'locked', '투표가 시작된 라운드는 참가자를 바꿀 수 없어요.', 409);
    need(out === 'ok', '라운드를 찾을 수 없어요.');
    dirty(); return {};
  },
  'POST admin/round-status': async (ctx) => {
    asAdmin(ctx);
    need(['open', 'closed'].includes(ctx.body.status), '상태 값이 올바르지 않아요.');
    const out = await store.setRoundStatus(int(ctx.body.id, 1, 1e9, '라운드'), ctx.body.status);
    need(out !== 'few', '참가자가 2명 이상이어야 투표를 시작할 수 있어요.', 409);
    need(out !== 'revealed', '결과를 공개한 라운드는 다시 열 수 없어요.', 409);
    need(out === 'ok', '라운드를 찾을 수 없어요.');
    dirty(); return {};
  },
  // 강당 스크린용. 투표 중에는 관리자에게도 득표수를 보내지 않아 화면에 새어 나갈 일이 없다
  'GET admin/stage': async (ctx) => {
    asAdmin(ctx);
    return { title: (await core()).body.title, rounds: (await store.rounds()).map((r) => ({ ...r, candidates: r.candidates.map(({ votes, ...c }) => (r.status === 'closed' ? { ...c, votes } : c)) })) };
  },
  // 무대 화면에서 '무대 시작'을 누르면 지금 순서를 복면가왕으로 바꿔 학생에게 대진표를 보여 준다. 투표가 한 번이라도 열린 뒤에는 순서를 건드리지 않는다
  'POST admin/stage-start': async (ctx) => {
    asAdmin(ctx);
    const act = (await store.acts()).find((a) => a.kind === 'vote'), started = (await store.rounds()).some((r) => r.status !== 'ready');
    if (act && !started) { await store.setSetting('currentAct', act.id); dirty(); }
    return {};
  },
  // 무대가 지금 보여 주는 라운드. 학생 화면에서 그 대결을 맨 위에 올린다
  'POST admin/stage-round': async (ctx) => { asAdmin(ctx); await store.setSetting('stageRound', int(ctx.body.id, 1, 1e9, '라운드')); dirty(); return {}; },
  // 비어 있는 2라운드와 결승을 이긴 가면으로 채운다: 2라운드는 첫째와 둘째 대결, 결승은 2라운드와 셋째 대결(부전승). 동점이면 비워 두고 관리자가 직접 넣는다
  'POST admin/stage-fill': async (ctx) => {
    asAdmin(ctx);
    const rounds = await store.rounds();
    if (rounds.length === 5) for (const [to, from] of [[3, [0, 1]], [4, [3, 2]]]) {
      const r = rounds[to], won = from.map((i) => { const x = rounds[i], top = Math.max(0, ...x.candidates.map((c) => c.votes)), best = x.candidates.filter((c) => c.votes === top); return x.status === 'closed' && top && best.length === 1 ? best[0] : null; });
      if (r.status === 'ready' && !r.candidates.length && won.every(Boolean)) await store.saveRound({ id: r.id, title: r.title, candidates: won.map((c) => ({ name: c.name, note: c.note })) });
    }
    dirty(); return {};
  },
  'POST admin/round-reveal': async (ctx) => { asAdmin(ctx); need(await store.revealRound(int(ctx.body.id, 1, 1e9, '라운드')), '투표를 마감한 뒤에 공개할 수 있어요.', 409); dirty(); return {}; },
  'POST admin/round-delete': async (ctx) => { asAdmin(ctx); await store.deleteRound(int(ctx.body.id, 1, 1e9, '라운드')); dirty(); return {}; },

  'POST admin/students': async (ctx) => {
    asAdmin(ctx);
    const ids = [...new Set(String(ctx.body.text ?? '').match(/\d+/g) ?? [])];
    need(ids.length, '학번을 한 줄에 하나씩 붙여 넣으세요.');
    const bad = ids.filter((x) => x.length < 4 || x.length > 8);
    need(!bad.length, `학번으로 보기 어려운 숫자가 있어요: ${bad.slice(0, 5).join(', ')}`);
    return { added: await store.addStudents(ids), total: ids.length };
  },
  'GET admin/pins': async (ctx) => { asAdmin(ctx); return (await store.students(onlyDigits(ctx.query.get('prefix')))).map((s) => ({ id: s.id, pin: studentPin(s.id, s.issue) })); },
  'GET admin/nicks': async (ctx) => { asAdmin(ctx); return store.nicks(); },
  'GET admin/student': async (ctx) => {
    asAdmin(ctx);
    const s = await store.student(onlyDigits(ctx.query.get('id')));
    need(s, '등록되지 않은 학번이에요.', 404);
    return { id: s.id, nick: s.nick, pin: studentPin(s.id, s.issue), count: (await store.me(s.id)).stamps.length, locked: await store.isLocked(`login:${s.id}`) };
  },
  'POST admin/student-delete': async (ctx) => { asAdmin(ctx); need(await store.deleteStudent(onlyDigits(ctx.body.id)), '등록되지 않았거나, 이미 로그인한 학번이라 지울 수 없어요.', 409); return {}; },
  'POST admin/reissue': async (ctx) => { asAdmin(ctx); need(await store.reissue(onlyDigits(ctx.body.id)), '등록되지 않은 학번이에요.', 404); await store.clearTries(`login:${onlyDigits(ctx.body.id)}`); return {}; },
  // pin 을 보내면 그 번호로, 비우면 새로 만든 번호로 바꾼다. 어느 쪽이든 들어와 있던 선생님은 로그아웃된다
  'POST admin/teacher-reissue': async (ctx) => {
    asAdmin(ctx);
    const pin = String(ctx.body.pin ?? '').trim();
    need(!pin || /^\d{6,8}$/.test(pin), '비밀번호는 숫자 6~8자리로 정해 주세요.');
    await store.setSetting('teacherPin', pin);
    await store.setSetting('teacherIssue', Number((await store.settings()).teacherIssue ?? 0) + 1);
    dirty(); return {};
  },
  'POST admin/unlock': async (ctx) => { asAdmin(ctx); await store.clearTries(`login:${onlyDigits(ctx.body.id)}`); return {}; },
  'POST admin/nick-clear': async (ctx) => { asAdmin(ctx); need(await store.clearNick(onlyDigits(ctx.body.id)), '등록되지 않은 학번이에요.', 404); return {}; },
  'POST admin/draw': async (ctx) => {
    asAdmin(ctx);
    const out = await store.draw(int(ctx.body.act, 1, 1e9, '추첨'), await goalOf());
    need(out, '추첨 순서를 찾을 수 없어요.', 404);
    return { ...out, winners: await store.winners() };
  },
  'POST admin/absent': async (ctx) => { asAdmin(ctx); need(await store.markAbsent(onlyDigits(ctx.body.id)), '당첨 기록이 없어요.', 404); return { winners: await store.winners() }; },
  'POST admin/draw-clear': async (ctx) => { asAdmin(ctx); await store.clearDraw(int(ctx.body.act, 1, 1e9, '추첨')); return { winners: await store.winners() }; },
  'POST admin/wipe': async (ctx) => { asAdmin(ctx); need(ctx.body.confirm === '삭제', '확인 글자가 맞지 않아요.'); await store.wipePeople(); dirty(); return {}; },
};

async function readBody(req) {
  if (process.env.VERCEL) { // Vercel이 이미 읽어 둔 내용을 쓴다
    try { return req.body && typeof req.body === 'object' ? req.body : {}; } catch { throw new Fail(400, '잘못된 요청이에요.'); }
  }
  let raw = '';
  for await (const part of req.setEncoding('utf8')) { raw += part; need(raw.length < 100_000, '내용이 너무 길어요.', 413); }
  try { const v = JSON.parse(raw || '{}'); return v && typeof v === 'object' ? v : {}; } catch { throw new Fail(400, '잘못된 요청이에요.'); }
}

export async function handle(req, res) {
  // 선생님 링크 /t/비밀번호 는 Vercel에서도 로컬에서도 원래 주소 그대로 들어온다
  const url = new URL(req.url.replace(/^\/t\/(\d+)(\?.*)?$/, '/api/t?pin=$1'), 'http://x');
  const ctx = { req, query: url.searchParams, cookies: [], cache: 'no-store', body: {} };
  let status = 200, out;
  try {
    // Vercel에서는 모든 /api 주소가 함수 하나로 모이고 원래 주소가 path 로 따라온다(vercel.json)
    const name = /^\/api(\/index)?$/.test(url.pathname) ? url.searchParams.get('path') ?? '' : url.pathname.slice(5);
    const key = `${req.method} ${name}`, route = Object.hasOwn(routes, key) && routes[key];
    need(route, '없는 주소예요.', 404);
    if (req.method === 'POST') {
      need((req.headers['content-type'] ?? '').startsWith('application/json'), '잘못된 요청이에요.', 415);
      ctx.body = await readBody(req);
    }
    out = await route(ctx);
  } catch (e) {
    status = e.status ?? 500;
    if (status === 500) console.error(e);
    ctx.cache = 'no-store';
    out = { error: status === 500 ? '서버에 문제가 생겼어요. 잠시 뒤 다시 해보세요.' : e.message };
  }
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': ctx.cache };
  if (ctx.cookies.length) headers['set-cookie'] = ctx.cookies;
  if (ctx.location) { status = 302; headers.location = ctx.location; }
  res.writeHead(status, headers).end(JSON.stringify(out));
}
