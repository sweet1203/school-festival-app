// 예시 데이터로 처음부터 다시 채운다.  npm run reset        (예시 학생과 활동 기록 포함)
//                                     npm run reset:empty  (부스·공연 예시만, 학생 없음)
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.js';
import { ADMIN_CODE, DB_FILE, ROOT } from './config.js';
import { staffCode, studentPin } from './codes.js';

const empty = process.argv.includes('--empty');

// 실제 축제 자료는 data/festival.json 에 둔다. 학생 이름이 들어가므로 저장소에 올리지 않는다(.gitignore).
// 그 파일이 없으면 content/sample.json 의 예시 자료를 쓴다.
const real = path.join(ROOT, 'data', 'festival.json'), hasReal = fs.existsSync(real);
const { title, booths, program } = JSON.parse(fs.readFileSync(hasReal ? real : path.join(ROOT, 'content', 'sample.json'), 'utf8'));
console.log(hasReal ? '실제 자료(data/festival.json)를 사용합니다.' : '예시 자료(content/sample.json)를 사용합니다.');

store.wipeAll();
for (const [k, v] of Object.entries({ title, date: '', goal: 8, currentAct: 0, allowPrint: 0, sample: empty ? 0 : 1, notice: '', blocked: '' })) store.setSetting(k, v);
for (const [cls, name, short, row, col, span] of booths) {
  const [g, c] = cls.split('-');
  store.saveBooth({ name, short, club: `${g}학년 ${c}반`, place: `${cls} 교실`, about: '', zone: `g${g}`, row, col, span });
}
let ord = 0, num = 0;
for (const { part, items } of program) for (const x of items) {
  const base = { ord: (ord += 10), part, num: '', start: '', team: '', about: '', draws: 0 };
  if (x === 'vote') store.saveAct({ ...base, kind: 'vote', title: '복면가왕', about: '노래를 모두 들은 뒤 투표 탭에서 투표하세요.' });
  else if (typeof x === 'number') store.saveAct({ ...base, kind: 'raffle', title: '행운권 추첨', draws: x });
  else store.saveAct({ ...base, kind: 'act', num: String(++num), title: x[0], team: x[1] ?? '', about: x[2] ?? '' });
}
store.saveRound(empty ? { title: '복면가왕', candidates: [] } : { title: '복면가왕 (예시)', candidates: [
  { name: '3교시 급식요정', note: '급식실에서 매일 마주치는 목소리' }, { name: '음악실 유령', note: '방과 후 음악실에 나타난다는 소문' },
  { name: '새벽 두 시 인강', note: '낮에는 늘 졸린 눈' }, { name: '체육복 여우', note: '운동장에서 가장 빠른 발' }] });

const out = [`이 파일은 예시용 접속 코드 모음입니다. 다른 사람에게 보내지 마세요.`, ``, `관리자 코드 (/admin)  ${ADMIN_CODE}`, ``, `부스 담당 코드 (/staff)`,
  ...store.booths().map((b) => `  ${staffCode(b.id)}  ${b.name}`)];
if (!empty) {
  const ids = [];
  for (let g = 1; g <= 3; g++) for (let c = 1; c <= 7; c++) for (let n = 1; n <= 24 && ids.length < 500; n++) ids.push(`${g}${String(c).padStart(2, '0')}${String(n).padStart(2, '0')}`);
  store.addStudents(ids);
  // 화면 확인용 활동 기록. 같은 결과가 나오도록 고정된 난수를 쓴다.
  let x = 7; const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
  const list = store.booths(), pull = list.map(() => 0.2 + rnd() * 0.45);
  store.tx(() => {
    for (const id of ids.slice(10)) list.forEach((b, i) => { if (rnd() < pull[i]) store.insertRaw.stamp(id, b.id, Date.now()); });
    for (const b of [1, 5, 10]) store.insertRaw.stamp('10101', b, Date.now());
  });
  store.booths().forEach((b) => store.setCrowd(b.id, b.count > 260 ? 2 : b.count > 170 ? 1 : 0));
  store.setRoundStatus(1, 'open');
  store.setSetting('currentAct', store.acts()[2].id);
  for (const [i, n] of ['떡볶이요정', '체육왕', '졸린판다', '급식1등', '파란우산'].entries()) store.setNick(ids[20 + i * 37], n, n);
  out.push(``, `예시 학생 (학번 / 비밀번호, 닉네임은 처음 로그인할 때 정합니다)`, ...ids.slice(0, 10).map((id) => `  ${id} / ${studentPin(id, 0)}`));
}
const file = path.join(path.dirname(DB_FILE), '시연계정.txt');
fs.writeFileSync(file, out.join('\n') + '\n', { mode: 0o600 });
console.log(`예시 데이터를 채웠습니다. 접속 코드: ${file}`);
