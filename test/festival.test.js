// 실제 서버를 따로 띄워 검사한다. 예시 데이터나 운영 데이터는 건드리지 않는다.
// 보통은 임시 폴더의 내장 Postgres로 돌리고, TEST_DATABASE_URL 을 주면 그 Postgres에 서버 3대를 붙여 배포 환경처럼 검사한다.
// 주의: TEST_DATABASE_URL 의 festival 자료는 모두 지워진다. 이름에 test 가 들어간 내 컴퓨터의 데이터베이스만 받는다.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'festival-')), URL_ = process.env.TEST_DATABASE_URL ?? '';
if (URL_) { const u = new URL(URL_); assert.ok(['localhost', '127.0.0.1'].includes(u.hostname) && u.pathname.includes('test'), '검사용 데이터베이스가 아니에요.'); }
const ports = URL_ ? [4197, 4198, 4199] : [4199];
Object.assign(process.env, { FESTIVAL_SECRET: 'test-only', ADMIN_CODE: '1234567890', DB_DIR: path.join(dir, 'pg'), DATABASE_URL: URL_, HOST: '127.0.0.1' });
const { studentPin, staffCode, boothCode, printCode, teacherPin } = await import('../lib/codes.js');
let servers = [], admin, turn = 0;
// 서버가 여러 대면 다른 서버에는 최대 2초 늦게 보인다
const settle = () => (URL_ ? new Promise((r) => setTimeout(r, 2100)) : null);
// 실제 요청은 동시에 100개까지만 보낸다. Mac의 연결 대기열이 128개라 그 이상은 앱이 아니라 검사 도구가 넘친다.
let flying = 0; const waiting = [];
const reach = async (...a) => {
  if (flying >= 100) await new Promise((r) => waiting.push(r)); else flying++;
  try { return await fetch(...a); } finally { waiting.length ? waiting.shift()() : flying--; }
};
const call = async (p, body, cookie = '') => {
  const r = await reach(`http://127.0.0.1:${ports[turn++ % ports.length]}/api/${p}`, { headers: { cookie, 'content-type': 'application/json' }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
  return { status: r.status, data: await r.json(), cookie: (r.headers.getSetCookie()[0] ?? '').split(';')[0] };
};
const login = async (id) => (await call('login', { id, pin: studentPin(id, 0), nick: `학생${id}` })).cookie;
const ids = Array.from({ length: 500 }, (_, i) => String(10101 + i));

before(async () => {
  if (URL_) {
    const { default: pg } = await import('pg'), c = new pg.Client(URL_);
    await c.connect();
    await c.query('drop schema if exists festival cascade');
    for (let i = 0; i < 2; i++) await c.query(fs.readFileSync('sql/schema.sql', 'utf8')); // 두 번 실행해도 괜찮아야 한다
    await c.end();
  }
  servers = ports.map((p) => spawn(process.execPath, ['server.js'], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PORT: String(p) } }));
  for (const p of ports) for (let i = 0; i < 100; i++) { try { await fetch(`http://127.0.0.1:${p}/api/hello`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  admin = (await call('staff/login', { code: '1234567890' })).cookie;
  assert.equal((await call('admin/students', { text: ids.join('\n') }, admin)).data.added, 500);
  for (const n of [1, 2, 3]) await call('admin/booth', { name: `부스${n}`, short: '부스', place: '1층', zone: 'g1', row: 1, col: n, span: 1 }, admin);
  await call('admin/round', { title: '1조', candidates: '가 | 소개\n나 | 소개' }, admin);
  await settle();
});
after(async () => { await Promise.all(servers.map((x) => new Promise((r) => { x.on('exit', r); x.kill(); }))); fs.rmSync(dir, { recursive: true, force: true }); });

test('복면가왕 대진표는 복면가왕 차례가 되거나 투표가 열려야 학생에게 보인다', async () => {
  const student = await login('10151'), seen = async () => (await call('state', null, student)).data.rounds.length;
  assert.equal(await seen(), 0);
  await call('admin/act', { kind: 'act', title: '앞', ord: 1 }, admin); await call('admin/act', { kind: 'vote', title: '복면가왕', ord: 2 }, admin);
  const { acts, rounds } = (await call('admin', null, admin)).data;
  await call('admin/settings', { currentAct: acts[0].id }, admin); await settle(); assert.equal(await seen(), 0);
  await call('admin/settings', { currentAct: acts[1].id }, admin); await settle(); assert.equal(await seen(), rounds.length);
  await call('admin/settings', { currentAct: 0 }, admin); await settle(); assert.equal(await seen(), 0);
  assert.equal((await call('admin/stage-start', {}, student)).status, 401); await settle(); assert.equal(await seen(), 0);
  assert.equal((await call('admin/stage-start', {}, admin)).status, 200); await settle(); assert.equal(await seen(), rounds.length, '무대를 시작하면 대진표가 보인다');
  await call('admin/settings', { currentAct: 0 }, admin); for (const x of acts) await call('admin/act-delete', { id: x.id }, admin);
  await settle(); assert.equal(await seen(), 0);
  assert.ok((await call('admin/stage', null, admin)).data.rounds.length); // 무대 화면에는 미리 보인다
});

test('틀린 코드, 로그인 없는 투표, 학생의 관리자 접근을 막는다', async () => {
  assert.equal((await call('login', { id: '10101', pin: '0000' })).status, 401);
  for (const p of ['state', 'staff', 'admin', 'admin/pins', 'admin/nicks']) assert.equal((await call(p)).status, 401, p);
  assert.deepEqual(Object.keys((await call('hello')).data), ['title']);
  assert.equal((await call('vote', { round: 1, candidate: 1 })).status, 401);
  const c = await login('10101');
  assert.equal((await call('admin', null, c)).status, 401);
  assert.equal((await call('staff', null, c.replace('fs_student', 'fs_staff'))).status, 401);
  assert.equal((await call('state', null, `${c}x`)).status, 401);
});

test('스탬프: 지금 코드만 되고, 같은 부스는 한 번만, 다른 부스 코드는 안 된다', async () => {
  const c = await login('10102');
  const code = boothCode(1);
  assert.equal((await call('stamp', { code: `1.${code}` }, c)).data.added, true);
  assert.equal((await call('stamp', { code }, c)).data.added, false);
  assert.equal((await call('stamp', { code: `2.${code}` }, c)).status, 400);
  assert.equal((await call('stamp', { code: boothCode(3, Date.now(), 3) }, c)).status, 400);
  assert.equal((await call('stamp', { code: printCode(2) }, c)).status, 400);
  await call('admin/settings', { allowPrint: true }, admin);
  await settle();
  assert.equal((await call('stamp', { code: printCode(2) }, c)).data.added, true);
  assert.deepEqual((await call('state', null, c)).data.me.stamps, [1, 2]);
});

test('코드를 계속 틀리면 잠시 막힌다', async () => {
  for (let i = 0; i < 5; i++) await call('login', { id: '10103', pin: '0000', nick: '가나' });
  assert.equal((await call('login', { id: '10103', pin: studentPin('10103', 0) })).status, 429);
});

test('비밀번호를 한꺼번에 100번 찍어도 5번만 확인해 준다', async () => {
  const rs = await Promise.all(Array.from({ length: 100 }, (_, i) => call('login', { id: '10105', pin: String(1000 + i), nick: '가나' })));
  assert.equal(rs.filter((r) => r.status === 401).length, 5);
  assert.equal(rs.filter((r) => r.status === 429).length, 95);
  await call('admin/unlock', { id: '10105' }, admin);
  assert.equal((await call('login', { id: '10105', pin: studentPin('10105', 0), nick: '풀린학생' })).status, 200);
});

test('Vercel 주소 방식(/api/index?path=)도 같은 결과를 준다', async () => {
  assert.equal((await call('index?path=hello')).status, 200);
  assert.equal((await call('index?path=admin/pins&prefix=10101', null, admin)).data.length, 1);
  assert.equal((await call('index?path=toString')).status, 404);
});

test('코드를 새로 발급하면 예전 로그인과 코드는 못 쓴다', async () => {
  const c = await login('10104');
  await call('admin/reissue', { id: '10104' }, admin);
  assert.equal((await call('state', null, c)).status, 401);
  assert.equal((await call('login', { id: '10104', pin: studentPin('10104', 0) })).status, 401);
  assert.equal((await call('login', { id: '10104', pin: studentPin('10104', 1), nick: '새닉네임' })).status, 200);
});

test('부스 담당자는 자기 부스 혼잡도만 바꾼다', async () => {
  const c = (await call('staff/login', { code: staffCode(2) })).cookie;
  assert.equal((await call('staff', null, c)).data.id, 2);
  await call('staff/crowd', { crowd: 2 }, c);
  await settle();
  assert.deepEqual((await call('state', null, await login('10110'))).data.booths.map((b) => b.crowd), [0, 2, 0]);
  assert.equal((await call('admin', null, c)).status, 401);
});

test('500명이 동시에 3번씩 투표해도 1인 1표', async () => {
  const people = ids.slice(5), cookies = await Promise.all(people.map(login));
  assert.equal((await call('vote', { round: 1, candidate: 1 }, cookies[0])).status, 409, '시작 전에는 투표할 수 없다');
  await call('admin/round-status', { id: 1, status: 'open' }, admin);
  const t = performance.now();
  const results = await Promise.all(cookies.flatMap((c, i) => [0, 1, 2].map((k) => call('vote', { round: 1, candidate: 1 + (i + k) % 2 }, c))));
  console.log(`  투표 요청 ${results.length}건 처리: ${Math.round(performance.now() - t)}ms`);
  assert.equal(results.filter((r) => r.status === 200).length, people.length);
  assert.equal(results.filter((r) => r.status === 409).length, people.length * 2);
  const r = (await call('admin', null, admin)).data.rounds[0];
  assert.equal(r.turnout, people.length);
  assert.equal(r.candidates[0].votes + r.candidates[1].votes, people.length);
  // 다시 로그인(다른 휴대폰)해도 투표할 수 없다
  assert.equal((await call('vote', { round: 1, candidate: 1 }, await login(people[0]))).status, 409);
});

test('공개 전에는 득표수가 새지 않고, 마감 후에만 공개된다', async () => {
  assert.equal((await call('admin/round-reveal', { id: 1 }, admin)).status, 409);
  assert.ok(!JSON.stringify((await call('state', null, await login('10110'))).data.rounds).includes('votes'));
  await call('admin/round-status', { id: 1, status: 'closed' }, admin);
  assert.equal((await call('vote', { round: 1, candidate: 1 }, await login('10102'))).status, 409);
  assert.equal((await call('admin/round-reveal', { id: 1 }, admin)).status, 200);
  await settle();
  assert.ok((await call('state', null, await login('10110'))).data.rounds[0].candidates[0].votes > 0);
  assert.equal((await call('admin/round-status', { id: 1, status: 'open' }, admin)).status, 409);
});

test('닉네임: 욕설·우회·중복·사칭을 막고, 재로그인 때는 비워도 된다', async () => {
  await call('admin/students', { text: '20101' }, admin);
  const id = '20101', pin = studentPin(id, 0), go = (nick) => call('login', { id, pin, nick });
  for (const bad of ['', '가', '아홉글자는너무길다', '씨발', '시1발', 'ㅅㅂ', '병신이야', 'SHIT', 'sh1t', '멍청이!', '12345', '관리자', '<b>hi</b>']) assert.notEqual((await go(bad)).status, 200, bad);
  for (const ok of ['떡볶이요정', 'grape', '체육왕1등']) assert.equal((await go(ok)).status, 200, ok);
  assert.equal((await go('')).data.nick, '체육왕1등');
  assert.equal((await call('login', { id: '10599', pin: studentPin('10599', 0), nick: '체육왕1등' })).status, 409);
  const c = (await go('')).cookie;
  await call('admin/settings', { blocked: '체육왕, 금지어' }, admin);
  assert.equal((await call('state', null, c)).data.me.nick, null, '새로 금지한 말이 든 닉네임은 지워진다');
  assert.equal((await call('nick', { nick: '금지어짱' }, c)).status, 400);
  assert.equal((await call('nick', { nick: '새이름' }, c)).data.nick, '새이름');
});

test('행운권: 스탬프를 채운 학생만, 정한 수만큼, 한 사람은 한 번만', async () => {
  await call('admin/settings', { goal: 2 }, admin);
  await settle();
  for (const draws of [3, 4]) await call('admin/act', { kind: 'raffle', title: '행운권 추첨', ord: draws, draws }, admin);
  const acts = (await call('admin', null, admin)).data.acts.map((a) => a.id);
  const good = ids.slice(20, 28), poor = ids.slice(30, 60);
  for (const id of good) { const c = await login(id); for (const b of [1, 2]) await call('stamp', { code: `${b}.${boothCode(b)}` }, c); }
  for (const id of poor) await call('stamp', { code: `1.${boothCode(1)}` }, await login(id));
  const eligible = new Set([...good, '10102']); // 10102 는 앞 검사에서 2개를 모았다
  assert.equal((await call('admin/draw', { act: acts[0] }, await login(good[0]))).status, 401, '학생은 추첨할 수 없다');
  const both = await Promise.all([1, 2].map(() => call('admin/draw', { act: acts[0] }, admin)));
  assert.equal(both[0].data.added + both[1].data.added, 3, '두 번 눌러도 3명만');
  let w = (await call('admin/absent', { id: both[1].data.winners[0].id }, admin)).data.winners;
  assert.equal((await call('admin/draw', { act: acts[0] }, admin)).data.added, 1, '자리에 없는 학생 대신 1명');
  w = (await call('admin/draw', { act: acts[1] }, admin)).data.winners;
  assert.equal(w.length, 8); assert.equal(new Set(w.map((x) => x.id)).size, 8);
  assert.ok(w.every((x) => eligible.has(x.id)));
  const winner = w.find((x) => !x.absent);
  const seen = await call('state', null, await login(winner.id));
  assert.doesNotMatch(JSON.stringify(seen.data), /행운|추첨|raffle|draws|"won"/, '추첨 순서와 당첨 여부는 당첨된 학생에게도 알리지 않는다');
  assert.equal(seen.data.goal, 2, '행운권에 필요한 스탬프 개수는 알려 준다');
  // 추첨 순서는 관리자에게만 보인다. 추첨하는 동안 학생에게는 앞 공연이 끝난 것으로 보인다
  for (const [title, ord] of [['앞 공연', 1], ['뒤 공연', 9]]) await call('admin/act', { kind: 'act', title, ord }, admin);
  const front = (await call('admin', null, admin)).data.acts.find((a) => a.title === '앞 공연').id, look = async (id) => { await call('admin/settings', { currentAct: id }, admin); await settle(); return (await call('state', null, await login(winner.id))).data; };
  const during = await look(acts[1]);
  assert.deepEqual(during.acts.map((a) => a.title), ['앞 공연', '뒤 공연']);
  assert.deepEqual([during.currentAct, during.paused], [front, true]);
  const playing = await look(front);
  assert.deepEqual([playing.currentAct, playing.paused], [front, false]);
  await call('admin/settings', { currentAct: 0 }, admin);
});

test('500명이 동시에 화면을 열어도 응답한다', async () => {
  const c = await login('10110'), t = performance.now(), slow = [];
  const rs = await Promise.all(ids.map(async () => { const s = performance.now(); const r = await call('state', null, c); slow.push(performance.now() - s); return r.status; }));
  console.log(`  동시 조회 500건: 전체 ${Math.round(performance.now() - t)}ms, 가장 느린 응답 ${Math.round(Math.max(...slow))}ms`);
  assert.ok(rs.every((s) => s === 200));
});

test('학교 로고: 관리자만 올리고, 그림 형식만 받고, 누구나 볼 수 있다', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  const student = await login('10150');
  assert.equal((await call('admin/settings', { logo: png }, student)).status, 401);
  for (const bad of ['javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,"><script>', `data:image/png;base64,${'A'.repeat(90_000)}`]) assert.equal((await call('admin/settings', { logo: bad }, admin)).status, 400, bad.slice(0, 30));
  assert.equal((await call('admin/settings', { logo: png }, admin)).status, 200);
  const r = await reach(`http://127.0.0.1:${ports[0]}/api/logo`);
  assert.equal((await r.json()).logo, png);
  assert.match(r.headers.get('cache-control'), /max-age=300/);
  assert.deepEqual(Object.keys((await call('hello')).data), ['title']); // 로그인 화면 첫 요청은 가볍게 그대로
  assert.equal((await call('admin/settings', { logo: '' }, admin)).status, 200);
  assert.equal((await call('logo')).data.logo, '');
});

test('다음 라운드: 이긴 가면이 2라운드와 결승에 들어가고, 동점이면 비워 둔다', async () => {
  const get = async () => (await call('admin', null, admin)).data.rounds, old = await get(), voter = await login('10152'), voter2 = await login('10153');
  for (const r of old) await call('admin/round-delete', { id: r.id }, admin);
  for (const [title, candidates] of [['1', '가\n나'], ['2', '다\n라'], ['3', '마\n바'], ['4', ''], ['5', '']]) await call('admin/round', { title, candidates }, admin);
  const play = async (i, picks) => { const r = (await get())[i]; await call('admin/round-status', { id: r.id, status: 'open' }, admin); await settle(); for (const [who, k] of picks) assert.equal((await call('vote', { round: r.id, candidate: r.candidates[k].id }, who)).status, 200); await call('admin/round-status', { id: r.id, status: 'closed' }, admin); };
  const names = async (i) => (await get())[i].candidates.map((c) => c.name).join();
  assert.equal((await call('admin/stage-fill', {}, voter)).status, 401);
  await play(0, [[voter, 1]]); await call('admin/stage-fill', {}, admin); assert.equal(await names(3), '');
  await play(1, [[voter, 0]]); await play(2, [[voter, 0], [voter2, 1]]); await call('admin/stage-fill', {}, admin); assert.equal(await names(3), '나,다');
  await play(3, [[voter, 1]]); await call('admin/stage-fill', {}, admin); assert.equal(await names(4), '', '셋째 대결이 동점이면 결승은 비워 둔다');
  const last = (await get())[4]; await call('admin/stage-round', { id: last.id }, admin); await settle();
  assert.equal((await call('state', null, voter)).data.stage, last.id);
  for (const r of await get()) await call('admin/round-delete', { id: r.id }, admin);
});

test('무대 화면: 관리자만 보고, 득표수는 마감한 뒤에만 받는다', async () => {
  const student = await login('10151');
  assert.equal((await call('admin/stage')).status, 401);
  assert.equal((await call('admin/stage', null, student)).status, 401);
  await call('admin/round', { title: '무대 라운드', candidates: '다\n라' }, admin);
  const find = async (cookie, p) => (await call(p, null, cookie)).data.rounds.find((r) => r.title === '무대 라운드');
  const { id, candidates } = await find(admin, 'admin/stage');
  await call('admin/round-status', { id, status: 'open' }, admin); await settle();
  assert.equal((await call('vote', { round: id, candidate: candidates[1].id }, student)).status, 200);
  const open = await find(admin, 'admin/stage');
  assert.equal(open.turnout, 1); assert.ok(open.candidates.every((c) => !('votes' in c)));
  await call('admin/round-status', { id, status: 'closed' }, admin); await settle();
  assert.deepEqual((await find(admin, 'admin/stage')).candidates.map((c) => c.votes), [0, 1]);
  assert.ok((await find(student, 'state')).candidates.every((c) => !('votes' in c)), '발표 전에는 학생에게 가지 않는다');
});

test('선생님 공통 아이디: 동시에 여러 명이 보고, 휴대폰마다 한 번씩만 투표하며, 스탬프와 관리 기능은 쓸 수 없다', async () => {
  // 로그인 쿠키(fs_student)와 기기 쿠키(fs_device)를 함께 돌려받는다
  const enter = async (pin, cookie = '', id = 'teacher') => {
    const r = await fetch(`http://127.0.0.1:${ports[0]}/api/teacher-login`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ id, pin }) });
    return { status: r.status, cookie: r.headers.getSetCookie().map((c) => c.split(';')[0]) };
  };
  assert.equal((await enter('000000')).status, 401);
  assert.equal((await enter(teacherPin(0), '', '10101')).status, 401);
  const phones = await Promise.all(Array.from({ length: 20 }, () => enter(teacherPin(0), '', ' Teacher ')));
  assert.ok(phones.every((p) => p.status === 200 && p.cookie.length === 2));
  const [a, b] = phones.map((p) => p.cookie[0]);
  // 바로 들어가는 링크: 맞으면 로그인된 채로, 틀리면 로그인 없이 앱으로 간다
  const link = async (pin) => { const r = await fetch(`http://127.0.0.1:${ports[0]}/t/${pin}`, { redirect: 'manual' }); return { status: r.status, to: r.headers.get('location'), cookie: r.headers.getSetCookie().map((c) => c.split(';')[0]) }; };
  const good = await link(teacherPin(0)), wrong = await link('000000');
  assert.deepEqual([good.status, good.to, wrong.status, wrong.to, wrong.cookie.length], [302, '/#teacher', 302, '/#teacher-old', 0]);
  assert.equal((await call('state', null, good.cookie[0])).data.me.teacher, true);
  const seen = (await call('state', null, a)).data;
  assert.equal(seen.me.teacher, true);
  assert.ok(seen.booths.length && 'count' in seen.booths[0]);
  assert.ok(seen.rounds.every((r) => !('teachers' in r)));
  assert.equal((await call('stamp', { code: `1.${boothCode(1)}` }, a)).status, 401);
  assert.equal((await call('nick', { nick: '가나' }, a)).status, 401);
  assert.equal((await call('admin', null, a)).status, 401);

  await call('admin/round', { title: '선생님도 투표', candidates: '가 | \n나 | ' }, admin);
  let round = (await call('admin', null, admin)).data.rounds.at(-1);
  const again = async () => (await call('admin', null, admin)).data.rounds.find((r) => r.id === round.id);
  const [x, y] = round.candidates.map((c) => c.id);
  assert.equal((await call('vote', { round: round.id, candidate: x }, a)).status, 409);
  await call('admin/round-status', { id: round.id, status: 'open' }, admin);
  // 스무 대가 세 번씩 한꺼번에 눌러도 한 대에 한 표
  const tries = await Promise.all(phones.flatMap((p) => [x, x, y].map((c) => call('vote', { round: round.id, candidate: c }, p.cookie[0]))));
  assert.equal(tries.filter((t) => t.status === 200).length, 20);
  assert.deepEqual(tries.find((t) => t.status === 200).data.voted.includes(round.id), true);
  // 로그아웃했다가 같은 휴대폰으로 다시 들어와도 또 투표할 수 없다
  const back = await enter(teacherPin(0), phones[0].cookie[1]);
  assert.equal((await call('vote', { round: round.id, candidate: y }, back.cookie[0])).status, 409);
  assert.equal((await call('vote', { round: round.id, candidate: y }, await login('10250'))).status, 200);
  round = await again();
  assert.deepEqual([round.turnout, round.teachers, round.candidates.reduce((n, c) => n + c.votes, 0)], [21, 20, 21]);
  // 선생님 표만 있어도 참가자를 바꿀 수 없다
  await call('admin/round', { title: '선생님만', candidates: '가\n나' }, admin);
  round = (await call('admin', null, admin)).data.rounds.at(-1);
  await call('admin/round-status', { id: round.id, status: 'open' }, admin);
  assert.equal((await call('vote', { round: round.id, candidate: round.candidates[0].id }, b)).status, 200);
  await call('admin/round-status', { id: round.id, status: 'closed' }, admin);
  assert.equal((await call('admin/round', { id: round.id, title: '선생님만', candidates: '다\n라' }, admin)).status, 409);
  // 비밀번호를 새로 발급하면 예전 로그인은 끊긴다
  await call('admin/teacher-reissue', {}, admin); await settle();
  assert.equal((await call('state', null, a)).status, 401);
  assert.equal((await enter(teacherPin(0))).status, 401);
  const c = await enter(teacherPin(1));
  assert.equal(c.status, 200);
  // 관리자가 번호를 직접 정할 수도 있다
  for (const pin of ['12345', '123456789', '12ab56']) assert.equal((await call('admin/teacher-reissue', { pin }, admin)).status, 400);
  await call('admin/teacher-reissue', { pin: '7654321' }, admin); await settle();
  assert.equal((await call('state', null, c.cookie[0])).status, 401);
  assert.equal((await enter(teacherPin(2))).status, 401);
  assert.equal((await enter('7654321')).status, 200);
  assert.equal((await call('admin', null, admin)).data.teacher.pin, '7654321');
  await call('admin/teacher-reissue', {}, admin); await settle();
  assert.equal((await enter('7654321')).status, 401);
  assert.equal((await enter(teacherPin(3))).status, 200);
});

test('발표 차례: 적은 표부터 떨어지고, 동점은 갈라놓지 않는다', async () => {
  const { announce } = await import('../public/common.js'), of = (...v) => announce(v.map((votes, i) => ({ id: i + 1, votes })));
  assert.deepEqual(of(10, 40, 5, 30), { total: 85, out: [[3], [1]], finalists: [2, 4], winners: [2] });
  assert.deepEqual(of(3, 9, 3, 9, 1), { total: 25, out: [[5], [1, 3]], finalists: [2, 4], winners: [2, 4] });
  assert.deepEqual(of(9, 5, 5), { total: 19, out: [], finalists: [1, 2, 3], winners: [1] });
  assert.deepEqual(of(7, 2), { total: 9, out: [], finalists: [1, 2], winners: [1] });
  assert.deepEqual(of(0, 0).winners, []);
});

test('잘못 등록한 학번만 지울 수 있고, 로그인한 학생은 지울 수 없다', async () => {
  await call('admin/students', { text: '77777' }, admin);
  assert.equal((await call('admin/student-delete', { id: '77777' })).status, 401);
  assert.equal((await call('admin/student-delete', { id: '77777' }, admin)).status, 200);
  assert.equal((await call('admin/student?id=77777', null, admin)).status, 404);
  await login('10102');
  assert.equal((await call('admin/student-delete', { id: '10102' }, admin)).status, 409);
  assert.equal((await call('admin/student?id=10102', null, admin)).status, 200);
});

test('시험 스탬프: 관리자만, 개수가 맞을 때만, 그 부스 것만 지운다', async () => {
  const counts = async () => Object.fromEntries((await call('admin', undefined, admin)).data.booths.map((b) => [b.id, b.count]));
  const before = await counts(), id = Number(Object.keys(before).find((k) => before[k] === 0));
  const c = await login('10444'); const put = await call("stamp", { code: `${id}.${boothCode(id)}` }, c); assert.equal(put.status, 200, JSON.stringify(put));
  assert.equal((await call('admin/stamps-clear', { booth: id, count: 1 }, c)).status, 401);
  assert.equal((await call('admin/stamps-clear', { booth: id, count: 2 }, admin)).status, 409);
  assert.equal((await counts())[id], 1);
  assert.equal((await call('admin/stamps-clear', { booth: id, count: 1 }, admin)).status, 200);
  assert.deepEqual(await counts(), before);
});

test('기록 삭제 뒤에는 학번이 남지 않는다', async () => {
  assert.equal((await call('admin/wipe', { confirm: '아니오' }, admin)).status, 400);
  assert.equal((await call('admin/wipe', { confirm: '삭제' }, admin)).status, 200);
  assert.deepEqual((await call('admin', null, admin)).data.stats, { students: 0, stamps: 0, joined: 0, wins: 0, entrants: 0 });
  assert.equal((await call('login', { id: '10102', pin: studentPin('10102', 0) })).status, 401);
});
