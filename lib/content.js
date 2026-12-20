// 부스와 공연 순서를 읽어 데이터베이스에 넣을 모양으로 바꾼다.
// 실제 축제 자료는 data/festival.json 에 둔다. 학생 이름이 들어가므로 저장소에 올리지 않는다(.gitignore).
// 그 파일이 없으면 content/sample.json 의 예시 자료를 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';

const real = path.join(ROOT, 'data', 'festival.json');
export const isReal = fs.existsSync(real);
export function content(sample = false) {
  const { title, booths, program } = JSON.parse(fs.readFileSync(isReal ? real : path.join(ROOT, 'content', 'sample.json'), 'utf8'));
  let ord = 0, num = 0;
  return {
    settings: { title, date: '', goal: '8', currentAct: '0', allowPrint: '0', sample: sample ? '1' : '0', notice: '', blocked: '' },
    booths: booths.map(([cls, name, short, row, col, span]) => { const [g, c] = cls.split('-'); return { name, short, club: `${g}학년 ${c}반`, place: `${cls} 교실`, about: '', zone: `g${g}`, row, col, span }; }),
    acts: program.flatMap(({ part, items }) => items.map((x) => {
      const base = { ord: (ord += 10), part, num: '', start: '', team: '', about: '', draws: 0 };
      if (x === 'vote') return { ...base, kind: 'vote', title: '복면가왕', about: '노래를 모두 들은 뒤 투표 탭에서 투표하세요.' };
      if (typeof x === 'number') return { ...base, kind: 'raffle', title: '행운권 추첨', draws: x };
      return { ...base, kind: 'act', num: String(++num), title: x[0], team: x[1] ?? '', about: x[2] ?? '' };
    })),
  };
}
