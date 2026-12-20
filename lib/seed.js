// 내 컴퓨터의 자료를 처음부터 다시 채운다.  npm run reset        (예시 학생과 활동 기록 포함)
//                                         npm run reset:empty  (부스와 공연만)
import fs from 'node:fs';
import path from 'node:path';
import { ADMIN_CODE, DATABASE_URL, ROOT } from './config.js';
import { staffCode, studentPin } from './codes.js';

// 배포한 데이터베이스의 실제 기록을 실수로 지우지 않도록 막는다
if (DATABASE_URL) { console.error('이 명령은 내 컴퓨터에서만 쓸 수 있습니다. DATABASE_URL 을 빼고 실행하세요.'); process.exit(1); }
const store = await import('./store.js'), { close } = await import('./db.js'), { content, isReal } = await import('./content.js');

const empty = process.argv.includes('--empty');
console.log(isReal ? '실제 자료(data/festival.json)를 사용합니다.' : '예시 자료(content/sample.json)를 사용합니다.');
await store.wipeAll();
console.log(await store.loadContent(content(!empty)));
await store.saveRound(empty ? { title: '복면가왕', candidates: [] } : { title: '복면가왕 (예시)', candidates: [
  { name: '3교시 급식요정', note: '급식실에서 매일 마주치는 목소리' }, { name: '음악실 유령', note: '방과 후 음악실에 나타난다는 소문' },
  { name: '새벽 두 시 인강', note: '낮에는 늘 졸린 눈' }, { name: '체육복 여우', note: '운동장에서 가장 빠른 발' }] });

const out = ['이 파일은 내 컴퓨터에서만 쓰는 접속 코드입니다. 다른 사람에게 보내지 마세요.', '', `관리자 코드 (/admin)  ${ADMIN_CODE}`, '', '부스 담당 코드 (/staff)',
  ...(await store.booths()).map((b) => `  ${staffCode(b.id)}  ${b.name}`)];
if (!empty) {
  const ids = [];
  for (let g = 1; g <= 3; g++) for (let c = 1; c <= 7; c++) for (let n = 1; n <= 24 && ids.length < 500; n++) ids.push(`${g}${String(c).padStart(2, '0')}${String(n).padStart(2, '0')}`);
  await store.addStudents(ids);
  // 화면 확인용 활동 기록. 같은 결과가 나오도록 고정된 난수를 쓴다.
  let x = 7; const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
  const list = await store.booths(), pull = list.map(() => 0.2 + rnd() * 0.45), pairs = [1, 5, 10].map((b) => ['10101', b]);
  for (const id of ids.slice(10)) list.forEach((b, i) => { if (rnd() < pull[i]) pairs.push([id, b.id]); });
  await store.addStamps(pairs);
  for (const b of await store.booths()) await store.setCrowd(b.id, b.count > 260 ? 2 : b.count > 170 ? 1 : 0);
  await store.setRoundStatus(1, 'open');
  await store.setSetting('currentAct', (await store.acts())[2].id);
  for (const [i, n] of ['떡볶이요정', '체육왕', '졸린판다', '급식1등', '파란우산'].entries()) await store.setNick(ids[20 + i * 37], n, n);
  out.push('', '예시 학생 (학번 / 비밀번호, 닉네임은 처음 로그인할 때 정합니다)', ...ids.slice(0, 10).map((id) => `  ${id} / ${studentPin(id, 0)}`));
}
const file = path.join(ROOT, 'data', '시연계정.txt');
fs.writeFileSync(file, out.join('\n') + '\n', { mode: 0o600 });
console.log(`접속 코드: ${file}`);
await close();
process.exit(0);
