// 배포할 때 붙여 넣을 파일 두 개를 data 폴더에 만든다.  npm run deploy:files
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomInt } from 'node:crypto';
import { ROOT } from './config.js';
import { content, isReal } from './content.js';

const dir = path.join(ROOT, 'data'), sqlFile = path.join(dir, '1-supabase에-붙여넣기.sql'), envFile = path.join(dir, '2-vercel-환경변수.env');
fs.mkdirSync(dir, { recursive: true });
const literal = JSON.stringify(content()).replaceAll("'", "''");
fs.writeFileSync(sqlFile, `${fs.readFileSync(path.join(ROOT, 'sql', 'schema.sql'), 'utf8')}
-- 부스와 공연 순서 넣기 (처음 한 번만 들어간다)
select festival.load_content('${literal}'::jsonb) as "결과";
`, { mode: 0o600 });
console.log(`${isReal ? '실제' : '예시'} 자료로 만들었습니다: ${sqlFile}`);

// 비밀값이 바뀌면 나눠 준 비밀번호가 모두 달라지므로 이미 있으면 다시 만들지 않는다
if (fs.existsSync(envFile)) console.log(`이미 있어서 그대로 두었습니다: ${envFile}`);
else {
  fs.writeFileSync(envFile, `DATABASE_URL=여기에_Supabase_주소를_붙여넣기
FESTIVAL_SECRET=${randomBytes(32).toString('hex')}
ADMIN_CODE=${Array.from({ length: 10 }, () => randomInt(10)).join('')}
`, { mode: 0o600 });
  console.log(`만들었습니다: ${envFile}`);
}
