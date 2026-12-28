// 데이터 저장소. 데이터베이스를 읽고 쓰는 문장은 전부 이 파일과 sql/schema.sql 에만 있다.
// 한 번에 하나만 일어나야 하는 일(투표, 추첨 등)은 schema.sql 의 함수가 처리한다.
import { q } from './db.js';

const one = async (sql, ...p) => (await q(sql, p))[0];
const hit = async (sql, ...p) => (await q(sql, p)).length > 0;

/* 설정 */
export const settings = async () => Object.fromEntries((await q('select key, value from festival.settings')).map((r) => [r.key, r.value]));
export const setSetting = (k, v) => q('insert into festival.settings values ($1, $2) on conflict (key) do update set value = excluded.value', [k, String(v)]);

/* 학생 */
export const student = (id) => one('select * from festival.students where id = $1', id);
export const students = (prefix = '') => q('select id, issue from festival.students where starts_with(id, $1) order by id', [prefix]);
export const addStudents = async (ids) => (await q('insert into festival.students (id) select unnest($1::text[]) on conflict do nothing returning id', [ids])).length;
// 잘못 등록한 학번 지우기. 한 번이라도 로그인했거나 스탬프, 투표 기록이 있으면 지우지 않는다
export const deleteStudent = (id) => hit(`delete from festival.students s where id = $1 and nick is null
  and not exists (select 1 from festival.stamps where student = s.id) and not exists (select 1 from festival.voted where student = s.id) returning id`, id);
export const reissue = (id) => hit('update festival.students set issue = issue + 1 where id = $1 returning id', id);
export const setNick = async (id, nick, key) => {
  try { return await hit('update festival.students set nick = $2, nick_key = $3 where id = $1 returning id', id, nick, key); } catch (e) {
    if (e.code === '23505') return false; // 다른 학생이 쓰는 닉네임
    throw e;
  }
};
export const clearNick = (id) => hit('update festival.students set nick = null, nick_key = null where id = $1 returning id', id);
export const nicks = () => q('select id, nick from festival.students where nick is not null order by id');
/** 학생 한 명의 상태를 한 번에 읽는다. 전교생이 주기적으로 부르므로 요청당 질의 하나로 끝낸다. */
export const me = (id) => one(`select s.id, s.issue, s.nick,
  coalesce((select json_agg(t.booth order by t.booth) from festival.stamps t where t.student = s.id), '[]') as stamps,
  coalesce((select json_agg(v.round) from festival.voted v where v.student = s.id), '[]') as voted
  from festival.students s where s.id = $1`, id);

/* 부스와 스탬프 */
export const booths = () => q(`select b.*, (select count(*) from festival.stamps s where s.booth = b.id)::int as count from festival.booths b order by b.id`);
export const saveBooth = (b) => {
  const v = [b.name, b.short, b.club, b.place, b.about, b.zone, b.row, b.col, b.span];
  return b.id ? q('update festival.booths set name=$1, short=$2, club=$3, place=$4, about=$5, zone=$6, "row"=$7, col=$8, span=$9 where id=$10', [...v, b.id])
    : q('insert into festival.booths (name, short, club, place, about, zone, "row", col, span) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)', v);
};
export const deleteBooth = (id) => q('delete from festival.booths where id = $1', [id]);
export const setCrowd = (id, crowd) => q('update festival.booths set crowd = $2 where id = $1', [id, crowd]);
export const addStamp = (sid, booth) => hit('insert into festival.stamps (student, booth) values ($1, $2) on conflict do nothing returning booth', sid, booth);
export const addStamps = (pairs) => q('insert into festival.stamps (student, booth) select * from unnest($1::text[], $2::int[]) on conflict do nothing', [pairs.map((x) => x[0]), pairs.map((x) => x[1])]);
/** 시험으로 찍은 스탬프 지우기. 적어 준 개수와 딱 맞을 때만 그 부스 것을 지운다 */
export const clearStamps = (booth, count) => hit('delete from festival.stamps where booth = $1 and (select count(*) from festival.stamps where booth = $1) = $2 returning student', booth, count);

/* 공연 */
export const acts = () => q('select * from festival.acts order by ord, id');
export const saveAct = (a) => {
  const v = [a.ord, a.part, a.num, a.kind, a.start, a.title, a.team, a.about, a.draws];
  return a.id ? q('update festival.acts set ord=$1, part=$2, num=$3, kind=$4, start=$5, title=$6, team=$7, about=$8, draws=$9 where id=$10', [...v, a.id])
    : q('insert into festival.acts (ord, part, num, kind, start, title, team, about, draws) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)', v);
};
export const deleteAct = (id) => q('delete from festival.acts where id = $1', [id]);

/* 행운권 추첨 */
export const entrants = async (goal) => (await one('select count(*)::int as n from festival.students s where (select count(*) from festival.stamps t where t.student = s.id) >= $1', goal)).n;
export const winners = () => q(`select w.student as id, w.act, w.absent, s.nick from festival.wins w join festival.students s on s.id = w.student order by w.at, w.student`);
export const draw = async (act, goal) => (await one('select festival.draw_raffle($1, $2) as r', act, goal)).r;
export const markAbsent = (sid) => hit('update festival.wins set absent = true where student = $1 and not absent returning student', sid);
export const clearDraw = (act) => q('delete from festival.wins where act = $1', [act]);

/* 투표 */
export async function rounds() {
  const [rs, cs] = await Promise.all([
    q('select r.*, (select count(*) from festival.teacher_voted t where t.round = r.id)::int as teachers, ((select count(*) from festival.voted v where v.round = r.id) + (select count(*) from festival.teacher_voted t where t.round = r.id))::int as turnout from festival.rounds r order by r.id'),
    q('select id, round, name, note, votes from festival.candidates order by id'),
  ]);
  return rs.map((r) => ({ ...r, candidates: cs.filter((c) => c.round === r.id).map(({ round, ...c }) => c) }));
}
export const saveRound = async (r) => (await one('select festival.save_round($1, $2, $3::jsonb) as r', r.id || 0, r.title, JSON.stringify(r.candidates))).r;
export const deleteRound = (id) => q('delete from festival.rounds where id = $1', [id]);
export const setRoundStatus = async (id, status) => (await one('select festival.set_round_status($1, $2) as r', id, status)).r;
export const revealRound = (id) => hit(`update festival.rounds set revealed = true where id = $1 and status = 'closed' returning id`, id);
export const vote = async (who, round, candidate, teacher = false) => (await one('select festival.cast_ballot($1, $2, $3, $4) as r', who, round, candidate, teacher)).r;
export const teacherVoted = async (device) => (await q('select round from festival.teacher_voted where device = $1', [device])).map((x) => x.round);

/* 코드 추측 막기 */
export const takeTry = async (key, max, rest = 60_000) => (await one('select festival.take_try($1, $2, $3) as ms', key, max, rest)).ms;
export const clearTries = (key) => q('delete from festival.tries where key = $1', [key]);
export const isLocked = (key) => hit('select 1 from festival.tries where key = $1 and until > now()', key);

export const stats = () => one(`select (select count(*) from festival.students)::int as students, (select count(*) from festival.stamps)::int as stamps,
  (select count(*) from festival.students where nick is not null)::int as joined, (select count(*) from festival.wins where not absent)::int as wins`);
export const wipePeople = () => q('select festival.wipe_people()');
export const loadContent = async (content) => (await one('select festival.load_content($1::jsonb) as r', JSON.stringify(content))).r;
export const wipeAll = () => q(`truncate festival.voted, festival.teacher_voted, festival.stamps, festival.wins, festival.tries, festival.students, festival.candidates, festival.rounds, festival.acts, festival.booths, festival.settings restart identity`);
