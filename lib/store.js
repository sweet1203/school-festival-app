// 데이터 저장소. 데이터베이스를 만지는 코드는 전부 이 파일에만 있다.
// 배포할 때 Supabase(Postgres)로 바꾸려면 이 파일만 다시 쓰면 된다.
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { DB_FILE } from './config.js';

fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
const db = new DatabaseSync(DB_FILE);
db.exec(`
PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS students (id TEXT PRIMARY KEY, issue INTEGER NOT NULL DEFAULT 0, nick TEXT, nick_key TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS booths (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, short TEXT NOT NULL, club TEXT NOT NULL, place TEXT NOT NULL,
  about TEXT NOT NULL, zone TEXT NOT NULL, row INTEGER NOT NULL, col INTEGER NOT NULL, span INTEGER NOT NULL,
  crowd INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS stamps (
  student TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  booth INTEGER NOT NULL REFERENCES booths(id) ON DELETE CASCADE,
  at INTEGER NOT NULL, PRIMARY KEY (student, booth));
CREATE INDEX IF NOT EXISTS stamps_booth ON stamps(booth);
CREATE TABLE IF NOT EXISTS acts (
  id INTEGER PRIMARY KEY, ord INTEGER NOT NULL, part TEXT NOT NULL, num TEXT NOT NULL, kind TEXT NOT NULL, start TEXT NOT NULL,
  title TEXT NOT NULL, team TEXT NOT NULL, about TEXT NOT NULL, draws INTEGER NOT NULL DEFAULT 0);
-- 행운권 당첨. 학생 한 명은 축제 전체에서 한 번만 뽑힌다. absent 는 불렀는데 자리에 없던 학생.
CREATE TABLE IF NOT EXISTS wins (
  student TEXT PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE, act INTEGER NOT NULL REFERENCES acts(id) ON DELETE CASCADE,
  absent INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rounds (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ready', revealed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS candidates (
  id INTEGER PRIMARY KEY, round INTEGER NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  name TEXT NOT NULL, note TEXT NOT NULL, votes INTEGER NOT NULL DEFAULT 0);
-- 비밀투표: '누가 투표했는지'만 남기고 '누구를 뽑았는지'는 학번과 연결하지 않는다.
CREATE TABLE IF NOT EXISTS voted (
  round INTEGER NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  student TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE, PRIMARY KEY (round, student));
CREATE TABLE IF NOT EXISTS fails (key TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
`);

const cache = new Map();
const st = (sql) => cache.get(sql) ?? cache.set(sql, db.prepare(sql)).get(sql);
const all = (sql, ...p) => st(sql).all(...p);
const one = (sql, ...p) => st(sql).get(...p);
const run = (sql, ...p) => st(sql).run(...p);
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const out = fn(); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

/* 설정 */
export const settings = () => Object.fromEntries(all('SELECT key, value FROM settings').map((r) => [r.key, r.value]));
export const setSetting = (k, v) => run('INSERT INTO settings VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, String(v));

/* 학생 */
export const student = (id) => one('SELECT * FROM students WHERE id = ?', id);
export const students = (prefix = '') => all('SELECT * FROM students WHERE substr(id, 1, ?) = ? ORDER BY id', prefix.length, prefix);
export const addStudents = (ids) => tx(() => ids.reduce((n, id) => n + Number(run('INSERT OR IGNORE INTO students (id) VALUES (?)', id).changes), 0));
export const reissue = (id) => run('UPDATE students SET issue = issue + 1 WHERE id = ?', id).changes > 0;
export const setNick = (id, nick, key) => {
  if (one('SELECT 1 FROM students WHERE nick_key = ? AND id <> ?', key, id)) return false;
  return run('UPDATE students SET nick = ?, nick_key = ? WHERE id = ?', nick, key, id).changes > 0;
};
export const clearNick = (id) => run('UPDATE students SET nick = NULL, nick_key = NULL WHERE id = ?', id).changes > 0;
export const nicks = () => all('SELECT id, nick FROM students WHERE nick IS NOT NULL ORDER BY id');
export const me = (id) => ({
  id, nick: student(id)?.nick ?? null,
  stamps: all('SELECT booth FROM stamps WHERE student = ?', id).map((r) => r.booth),
  voted: all('SELECT round FROM voted WHERE student = ?', id).map((r) => r.round),
  won: !!one('SELECT 1 FROM wins WHERE student = ? AND absent = 0', id),
});

/* 부스와 스탬프 */
export const booths = () => all(`SELECT b.*, (SELECT count(*) FROM stamps s WHERE s.booth = b.id) AS count FROM booths b ORDER BY b.id`);
export const boothIds = () => all('SELECT id FROM booths').map((r) => r.id);
export const saveBooth = (b) => {
  const v = [b.name, b.short, b.club, b.place, b.about, b.zone, b.row, b.col, b.span];
  if (b.id) return run('UPDATE booths SET name=?, short=?, club=?, place=?, about=?, zone=?, row=?, col=?, span=? WHERE id=?', ...v, b.id);
  return run('INSERT INTO booths (name, short, club, place, about, zone, row, col, span) VALUES (?,?,?,?,?,?,?,?,?)', ...v);
};
export const deleteBooth = (id) => run('DELETE FROM booths WHERE id = ?', id);
export const setCrowd = (id, crowd) => run('UPDATE booths SET crowd = ? WHERE id = ?', crowd, id);
export const addStamp = (sid, booth) => run('INSERT OR IGNORE INTO stamps VALUES (?, ?, ?)', sid, booth, Date.now()).changes > 0;

/* 공연 */
export const acts = () => all('SELECT * FROM acts ORDER BY ord, id');
export const saveAct = (a) => a.id
  ? run('UPDATE acts SET ord=?, part=?, num=?, kind=?, start=?, title=?, team=?, about=?, draws=? WHERE id=?', a.ord, a.part, a.num, a.kind, a.start, a.title, a.team, a.about, a.draws, a.id)
  : run('INSERT INTO acts (ord, part, num, kind, start, title, team, about, draws) VALUES (?,?,?,?,?,?,?,?,?)', a.ord, a.part, a.num, a.kind, a.start, a.title, a.team, a.about, a.draws);
export const deleteAct = (id) => run('DELETE FROM acts WHERE id = ?', id);

/* 행운권 추첨 */
const ENTRY = `FROM students s WHERE (SELECT count(*) FROM stamps t WHERE t.student = s.id) >= ?`;
export const entrants = (goal) => one(`SELECT count(*) AS n ${ENTRY}`, goal).n;
export const winners = () => all(`SELECT w.student AS id, w.act, w.absent, s.nick, (SELECT count(*) FROM stamps t WHERE t.student = s.id) AS stamps
  FROM wins w JOIN students s ON s.id = w.student ORDER BY w.at, w.rowid`);
/** 정해진 수에서 모자라는 만큼만 뽑는다. 버튼을 두 번 눌러도 더 뽑히지 않는다. */
export const draw = (actId, goal) => tx(() => {
  const act = one(`SELECT * FROM acts WHERE id = ? AND kind = 'raffle'`, actId);
  if (!act) return null;
  const need = act.draws - one('SELECT count(*) AS n FROM wins WHERE act = ? AND absent = 0', actId).n;
  const pool = all(`SELECT s.id ${ENTRY} AND s.id NOT IN (SELECT student FROM wins)`, goal).map((r) => r.id);
  let added = 0;
  while (added < need && pool.length) {
    const [id] = pool.splice(randomInt(pool.length), 1); // 조건을 채운 학생은 모두 같은 확률
    run('INSERT INTO wins (student, act, at) VALUES (?,?,?)', id, actId, Date.now()); added++;
  }
  return { added, short: Math.max(0, need - added) };
});
export const markAbsent = (sid) => run('UPDATE wins SET absent = 1 WHERE student = ? AND absent = 0', sid).changes > 0;
export const clearDraw = (actId) => run('DELETE FROM wins WHERE act = ?', actId);

/* 투표 */
export function rounds() {
  const cands = all('SELECT * FROM candidates ORDER BY id');
  return all('SELECT r.*, (SELECT count(*) FROM voted v WHERE v.round = r.id) AS turnout FROM rounds r ORDER BY r.id')
    .map((r) => ({ ...r, revealed: !!r.revealed, candidates: cands.filter((c) => c.round === r.id).map(({ round, ...c }) => c) }));
}
export const saveRound = (r) => tx(() => {
  if (r.id) {
    const cur = one('SELECT r.status, (SELECT count(*) FROM voted WHERE round = r.id) AS n FROM rounds r WHERE id = ?', r.id);
    if (!cur) return 'missing';
    if (cur.status === 'open' || cur.n > 0) return 'locked';
    run('UPDATE rounds SET title = ? WHERE id = ?', r.title, r.id);
    run('DELETE FROM candidates WHERE round = ?', r.id);
  }
  const id = r.id || run('INSERT INTO rounds (title) VALUES (?)', r.title).lastInsertRowid;
  for (const c of r.candidates) run('INSERT INTO candidates (round, name, note) VALUES (?,?,?)', id, c.name, c.note);
  return 'ok';
});
export const deleteRound = (id) => run('DELETE FROM rounds WHERE id = ?', id);
export const setRoundStatus = (id, status) => tx(() => {
  const r = one('SELECT * FROM rounds WHERE id = ?', id);
  if (!r) return 'missing';
  if (status === 'open') {
    if (r.revealed) return 'revealed';
    if (one('SELECT count(*) AS n FROM candidates WHERE round = ?', id).n < 2) return 'few';
    run(`UPDATE rounds SET status = 'closed' WHERE status = 'open' AND id <> ?`, id);
  }
  run('UPDATE rounds SET status = ? WHERE id = ?', status, id);
  return 'ok';
});
export const revealRound = (id) => run(`UPDATE rounds SET revealed = 1 WHERE id = ? AND status = 'closed'`, id).changes > 0;
// 투표 여부 기록과 득표 증가를 한 번에 처리한다. PRIMARY KEY(round, student)가 두 번째 표를 막는다.
export const vote = (sid, round, candidate) => tx(() => {
  if (one('SELECT status FROM rounds WHERE id = ?', round)?.status !== 'open') return 'closed';
  if (!one('SELECT 1 FROM candidates WHERE id = ? AND round = ?', candidate, round)) return 'missing';
  if (!run('INSERT OR IGNORE INTO voted VALUES (?, ?)', round, sid).changes) return 'already';
  run('UPDATE candidates SET votes = votes + 1 WHERE id = ?', candidate);
  return 'ok';
});

/* 코드 추측 막기: 연속으로 틀리면 잠시 쉬게 한다 */
export const lockedFor = (key) => Math.max(0, (one('SELECT until FROM fails WHERE key = ?', key)?.until ?? 0) - Date.now());
export const addFail = (key, max, rest = 60_000) => tx(() => {
  const n = (one('SELECT n FROM fails WHERE key = ?', key)?.n ?? 0) + 1;
  run('INSERT INTO fails VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET n = excluded.n, until = excluded.until', key, n >= max ? 0 : n, n >= max ? Date.now() + rest : 0);
});
export const clearFails = (key) => run('DELETE FROM fails WHERE key = ?', key);

export const stats = () => one(`SELECT (SELECT count(*) FROM students) AS students, (SELECT count(*) FROM stamps) AS stamps,
  (SELECT count(*) FROM students WHERE nick IS NOT NULL) AS joined, (SELECT count(*) FROM wins WHERE absent = 0) AS wins`);
/** 학번과 모든 활동 기록을 지운다. 부스·공연·라운드 정보는 남는다. */
export const wipePeople = () => {
  tx(() => {
    for (const t of ['voted', 'stamps', 'wins', 'students', 'fails']) db.exec(`DELETE FROM ${t}`);
    db.exec(`UPDATE candidates SET votes = 0; UPDATE rounds SET status = 'ready', revealed = 0;`);
  });
  db.exec('PRAGMA wal_checkpoint(TRUNCATE); VACUUM;');
};
export const wipeAll = () => tx(() => {
  for (const t of ['voted', 'stamps', 'wins', 'students', 'fails', 'candidates', 'rounds', 'acts', 'booths', 'settings']) db.exec(`DELETE FROM ${t}`);
});
export const insertRaw = { stamp: (s, b, at) => run('INSERT OR IGNORE INTO stamps VALUES (?,?,?)', s, b, at) };
