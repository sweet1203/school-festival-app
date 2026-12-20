// 모든 /api 요청 처리. 로컬 서버(server.js)와 Vercel 함수가 같은 함수를 쓸 수 있게 만들었다.
import * as store from './store.js';
import { ADMIN_CODE } from './config.js';
import { WINDOW, boothCode, makeToken, printCode, readToken, same, staffCode, studentPin } from './codes.js';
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

/* 전교생이 함께 보는 정보. 잠깐 보관해서 한꺼번에 접속해도 DB를 매번 읽지 않는다. */
let shared = { at: 0, body: null };
const dirty = () => { shared.at = 0; };
function state() {
  if (Date.now() - shared.at < 2000) return shared.body;
  const s = store.settings();
  shared = {
    at: Date.now(),
    body: {
      title: s.title ?? '학교 축제', date: s.date ?? '', notice: s.notice ?? '', goal: Number(s.goal ?? 8), currentAct: Number(s.currentAct ?? 0), sample: s.sample === '1',
      booths: store.booths(), acts: store.acts().map(({ draws, ...a }) => a), // 추첨 인원은 학생에게 보내지 않는다
      rounds: store.rounds().map((r) => ({ ...r, candidates: r.candidates.map(({ votes, ...c }) => (r.revealed ? { ...c, votes } : c)) })),
    },
  };
  return shared.body;
}

const cookieOf = (req, name) => (req.headers.cookie ?? '').split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
const setCookie = (ctx, name, value, days = 3) => {
  const secure = ctx.req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  ctx.cookies.push(`${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${value ? days * 86400 : 0}${secure}`);
};
function asStudent(ctx) {
  const t = readToken(cookieOf(ctx.req, 'fs_student'));
  const s = t?.role === 'student' && store.student(t.sub);
  need(s && s.issue === t.issue, '먼저 학번으로 로그인하세요.', 401);
  return s.id;
}
const staffToken = (ctx) => readToken(cookieOf(ctx.req, 'fs_staff'));
function asBooth(ctx) {
  const t = staffToken(ctx);
  need(t?.role === 'booth', '부스 담당자 코드로 로그인하세요.', 401);
  const b = store.booths().find((x) => x.id === t.sub);
  need(b, '삭제된 부스예요.', 401);
  return b;
}
const goalOf = () => Number(store.settings().goal ?? 8);
const asAdmin = (ctx) => need(staffToken(ctx)?.role === 'admin', '관리자 코드로 로그인하세요.', 401);
const ipOf = (req) => (process.env.VERCEL && req.headers['x-forwarded-for']?.split(',')[0]) || req.socket?.remoteAddress || '?';
const guard = (key) => {
  const ms = store.lockedFor(key);
  need(!ms, `여러 번 틀려서 잠시 막혔어요. ${Math.ceil(ms / 1000)}초 뒤에 다시 해보세요.`, 429);
};

const blockedWords = (v = store.settings().blocked ?? '') => v.split(/[\s,]+/).filter((w) => w.length > 1).map(nickKey);
function saveNick(id, value) {
  const nick = String(value ?? '').trim().normalize('NFC');
  need(nick, '축제에서 쓸 닉네임을 정해 주세요.');
  const problem = nickProblem(nick, blockedWords());
  need(!problem, problem);
  need(store.setNick(id, nick, nickKey(nick)), '다른 학생이 이미 쓰는 닉네임이에요.', 409);
}

const routes = {
  // 로그인 전에는 축제 이름만 보인다. 공연 목록에 학생 이름이 있어 로그인한 사람에게만 내용을 보낸다.
  'GET hello': () => ({ title: state().title }),
  'GET state': (ctx) => { const id = asStudent(ctx); return { ...state(), me: store.me(id) }; },

  'POST login': (ctx) => {
    const id = onlyDigits(ctx.body.id), pin = onlyDigits(ctx.body.pin), key = `login:${id}`;
    need(id && id.length <= 8, '학번을 입력하세요.');
    guard(key);
    const s = store.student(id);
    if (!s || !same(pin, studentPin(id, s.issue))) {
      if (s) store.addFail(key, 5, 300_000); // 4자리라서 5번 틀리면 5분 쉰다
      throw new Fail(401, '학번이나 비밀번호가 맞지 않아요.');
    }
    store.clearFails(key);
    // 다시 로그인할 때 닉네임 칸을 비우면 전에 정한 닉네임을 그대로 쓴다
    if (String(ctx.body.nick ?? '').trim() || !s.nick) saveNick(id, ctx.body.nick);
    setCookie(ctx, 'fs_student', makeToken('student', id, s.issue));
    return store.me(id);
  },
  'POST nick': (ctx) => { const id = asStudent(ctx); saveNick(id, ctx.body.nick); return store.me(id); },
  'POST logout': (ctx) => { setCookie(ctx, 'fs_student', ''); return {}; },

  'POST stamp': (ctx) => {
    const sid = asStudent(ctx), key = `stamp:${sid}`;
    guard(key);
    const [a, b] = String(ctx.body.code ?? '').split('.');
    const code = onlyDigits(b ?? a), only = b === undefined ? null : Number(a);
    const printOk = store.settings().allowPrint === '1';
    const booth = store.boothIds().find((id) => (only === null || id === only)
      && (same(code, boothCode(id)) || same(code, boothCode(id, Date.now(), 1)) || (printOk && same(code, printCode(id)))));
    if (!booth) { store.addFail(key, 10); throw new Fail(400, '코드가 맞지 않거나 시간이 지났어요. 부스 화면의 새 코드를 확인하세요.'); }
    store.clearFails(key);
    const added = store.addStamp(sid, booth);
    if (added) dirty();
    return { booth, added, me: store.me(sid) };
  },
  'POST vote': (ctx) => {
    const sid = asStudent(ctx);
    const out = store.vote(sid, int(ctx.body.round, 1, 1e9, '라운드'), int(ctx.body.candidate, 1, 1e9, '참가자'));
    need(out !== 'already', '이 라운드에는 이미 투표했어요.', 409);
    need(out !== 'closed', '지금은 투표 시간이 아니에요.', 409);
    need(out === 'ok', '참가자를 찾을 수 없어요.');
    return store.me(sid);
  },

  /* 부스 담당자·관리자 */
  'POST staff/login': (ctx) => {
    const code = onlyDigits(ctx.body.code), key = `staff:${ipOf(ctx.req)}`;
    guard(key);
    if (same(code, ADMIN_CODE)) { setCookie(ctx, 'fs_staff', makeToken('admin', 0)); return { role: 'admin' }; }
    const booth = store.boothIds().find((id) => same(code, staffCode(id)));
    if (!booth) { store.addFail(key, 30); throw new Fail(401, '운영 코드가 맞지 않아요.'); }
    setCookie(ctx, 'fs_staff', makeToken('booth', booth));
    return { role: 'booth' };
  },
  'POST staff/logout': (ctx) => { setCookie(ctx, 'fs_staff', ''); return {}; },
  'GET staff': (ctx) => {
    const { id, name, place, crowd, count } = asBooth(ctx);
    return { id, name, place, crowd, count, code: boothCode(id), left: WINDOW - (Date.now() % WINDOW), window: WINDOW };
  },
  'POST staff/crowd': (ctx) => { store.setCrowd(asBooth(ctx).id, int(ctx.body.crowd, 0, 2, '혼잡도')); dirty(); return {}; },

  'GET admin': (ctx) => {
    asAdmin(ctx);
    return {
      settings: store.settings(), stats: { ...store.stats(), entrants: store.entrants(goalOf()) }, winners: store.winners(), acts: store.acts(), rounds: store.rounds(),
      booths: store.booths().map((b) => ({ ...b, staffCode: staffCode(b.id), printCode: printCode(b.id) })),
    };
  },
  'POST admin/settings': (ctx) => {
    asAdmin(ctx);
    const rules = {
      title: (v) => text(v, 30, '축제 이름'), date: (v) => text(v, 40, '날짜', false), notice: (v) => text(v, 120, '공지', false),
      goal: (v) => int(v, 1, 99, '스탬프 목표'), currentAct: (v) => int(v, 0, 1e9, '현재 공연'), allowPrint: (v) => (v ? '1' : '0'), blocked: (v) => text(v, 500, '금지할 말', false),
    };
    const done = Object.entries(ctx.body).filter(([k]) => Object.hasOwn(rules, k)).map(([k, v]) => [k, rules[k](v)]);
    for (const [k, v] of done) store.setSetting(k, v);
    // 새로 금지한 말이 든 닉네임은 지워서 다시 정하게 한다
    if ('blocked' in ctx.body) for (const x of store.nicks()) if (nickProblem(x.nick, blockedWords())) store.clearNick(x.id);
    dirty(); return {};
  },
  'POST admin/booth': (ctx) => {
    asAdmin(ctx);
    const b = ctx.body, zone = text(b.zone, 10, '구역');
    need(['g1', 'g2', 'etc'].includes(zone), '구역 값이 올바르지 않아요.');
    const col = int(b.col, 1, 12, '가로 위치'), span = int(b.span, 1, 12, '너비');
    need(col + span <= 13, '가로 위치와 너비가 지도를 벗어나요.');
    store.saveBooth({
      id: b.id ? int(b.id, 1, 1e9, '부스') : 0, name: text(b.name, 20, '부스 이름'), short: text(b.short, 3, '도장 글자'), club: text(b.club, 30, '운영 동아리', false),
      place: text(b.place, 30, '장소'), about: text(b.about, 200, '소개', false), zone, row: int(b.row, 1, 6, '줄'), col, span,
    });
    dirty(); return {};
  },
  'POST admin/booth-delete': (ctx) => { asAdmin(ctx); store.deleteBooth(int(ctx.body.id, 1, 1e9, '부스')); dirty(); return {}; },
  'POST admin/act': (ctx) => {
    asAdmin(ctx);
    const a = ctx.body, start = text(a.start, 5, '시작 시간', false), kind = text(a.kind, 10, '종류');
    need(!start || /^([01]\d|2[0-3]):[0-5]\d$/.test(start), '시작 시간은 13:30처럼 입력하세요.');
    need(['act', 'raffle', 'vote'].includes(kind), '종류 값이 올바르지 않아요.');
    store.saveAct({
      id: a.id ? int(a.id, 1, 1e9, '공연') : 0, ord: int(a.ord, 0, 9999, '나오는 차례'), part: text(a.part, 10, '부', false), num: text(a.num, 5, '번호', false), kind, start,
      title: text(a.title, 40, '제목'), team: text(a.team, 40, '팀 정보', false), about: text(a.about, 200, '소개', false), draws: kind === 'raffle' ? int(a.draws, 1, 100, '뽑을 인원') : 0,
    });
    dirty(); return {};
  },
  'POST admin/act-delete': (ctx) => { asAdmin(ctx); store.deleteAct(int(ctx.body.id, 1, 1e9, '공연')); dirty(); return {}; },
  'POST admin/round': (ctx) => {
    asAdmin(ctx);
    const candidates = String(ctx.body.candidates ?? '').split('\n').map((l) => l.trim()).filter(Boolean)
      .map((l) => { const [name, ...rest] = l.split('|'); return { name: text(name, 20, '가면 이름'), note: text(rest.join('|'), 60, '참가자 소개', false) }; });
    need(candidates.length <= 10, '참가자는 10명까지 넣을 수 있어요.');
    const out = store.saveRound({ id: ctx.body.id ? int(ctx.body.id, 1, 1e9, '라운드') : 0, title: text(ctx.body.title, 30, '라운드 이름'), candidates });
    need(out !== 'locked', '투표가 시작된 라운드는 참가자를 바꿀 수 없어요.', 409);
    need(out === 'ok', '라운드를 찾을 수 없어요.');
    dirty(); return {};
  },
  'POST admin/round-status': (ctx) => {
    asAdmin(ctx);
    need(['open', 'closed'].includes(ctx.body.status), '상태 값이 올바르지 않아요.');
    const out = store.setRoundStatus(int(ctx.body.id, 1, 1e9, '라운드'), ctx.body.status);
    need(out !== 'few', '참가자가 2명 이상이어야 투표를 시작할 수 있어요.', 409);
    need(out !== 'revealed', '결과를 공개한 라운드는 다시 열 수 없어요.', 409);
    need(out === 'ok', '라운드를 찾을 수 없어요.');
    dirty(); return {};
  },
  'POST admin/round-reveal': (ctx) => { asAdmin(ctx); need(store.revealRound(int(ctx.body.id, 1, 1e9, '라운드')), '투표를 마감한 뒤에 공개할 수 있어요.', 409); dirty(); return {}; },
  'POST admin/round-delete': (ctx) => { asAdmin(ctx); store.deleteRound(int(ctx.body.id, 1, 1e9, '라운드')); dirty(); return {}; },

  'POST admin/students': (ctx) => {
    asAdmin(ctx);
    const ids = [...new Set(String(ctx.body.text ?? '').match(/\d+/g) ?? [])];
    need(ids.length, '학번을 한 줄에 하나씩 붙여 넣으세요.');
    const bad = ids.filter((x) => x.length < 4 || x.length > 8);
    need(!bad.length, `학번으로 보기 어려운 숫자가 있어요: ${bad.slice(0, 5).join(', ')}`);
    return { added: store.addStudents(ids), total: ids.length };
  },
  'GET admin/pins': (ctx) => { asAdmin(ctx); return store.students(onlyDigits(ctx.query.get('prefix'))).map((s) => ({ id: s.id, pin: studentPin(s.id, s.issue) })); },
  'GET admin/nicks': (ctx) => { asAdmin(ctx); return store.nicks(); },
  'GET admin/student': (ctx) => {
    asAdmin(ctx);
    const s = store.student(onlyDigits(ctx.query.get('id')));
    need(s, '등록되지 않은 학번이에요.', 404);
    return { id: s.id, nick: s.nick, pin: studentPin(s.id, s.issue), count: store.me(s.id).stamps.length, locked: store.lockedFor(`login:${s.id}`) > 0 };
  },
  'POST admin/reissue': (ctx) => { asAdmin(ctx); need(store.reissue(onlyDigits(ctx.body.id)), '등록되지 않은 학번이에요.', 404); store.clearFails(`login:${onlyDigits(ctx.body.id)}`); return {}; },
  'POST admin/unlock': (ctx) => { asAdmin(ctx); store.clearFails(`login:${onlyDigits(ctx.body.id)}`); return {}; },
  'POST admin/nick-clear': (ctx) => { asAdmin(ctx); need(store.clearNick(onlyDigits(ctx.body.id)), '등록되지 않은 학번이에요.', 404); return {}; },
  'POST admin/draw': (ctx) => {
    asAdmin(ctx);
    const out = store.draw(int(ctx.body.act, 1, 1e9, '추첨'), goalOf());
    need(out, '추첨 순서를 찾을 수 없어요.', 404);
    return { ...out, winners: store.winners() };
  },
  'POST admin/absent': (ctx) => { asAdmin(ctx); need(store.markAbsent(onlyDigits(ctx.body.id)), '당첨 기록이 없어요.', 404); return { winners: store.winners() }; },
  'POST admin/draw-clear': (ctx) => { asAdmin(ctx); store.clearDraw(int(ctx.body.act, 1, 1e9, '추첨')); return { winners: store.winners() }; },
  'POST admin/wipe': (ctx) => { asAdmin(ctx); need(ctx.body.confirm === '삭제', '확인 글자가 맞지 않아요.'); store.wipePeople(); dirty(); return {}; },
};

async function readBody(req) {
  if (req.body !== undefined) return typeof req.body === 'object' && req.body ? req.body : {};
  let raw = '';
  for await (const part of req.setEncoding('utf8')) { raw += part; need(raw.length < 100_000, '내용이 너무 길어요.', 413); }
  try { const v = JSON.parse(raw || '{}'); return v && typeof v === 'object' ? v : {}; } catch { throw new Fail(400, '잘못된 요청이에요.'); }
}

export async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const ctx = { req, query: url.searchParams, cookies: [], cache: 'no-store', body: {} };
  let status = 200, out;
  try {
    const route = routes[`${req.method} ${url.pathname.replace(/^\/api\//, '')}`];
    need(route, '없는 주소예요.', 404);
    if (req.method === 'POST') {
      need((req.headers['content-type'] ?? '').startsWith('application/json'), '잘못된 요청이에요.', 415);
      ctx.body = await readBody(req);
    }
    out = route(ctx);
  } catch (e) {
    status = e.status ?? 500;
    if (status === 500) console.error(e);
    ctx.cache = 'no-store';
    out = { error: status === 500 ? '서버에 문제가 생겼어요. 잠시 뒤 다시 해보세요.' : e.message };
  }
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': ctx.cache };
  if (ctx.cookies.length) headers['set-cookie'] = ctx.cookies;
  res.writeHead(status, headers).end(JSON.stringify(out));
}
