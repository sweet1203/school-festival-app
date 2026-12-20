// 데이터베이스 연결. DATABASE_URL 이 있으면 그 Postgres(Supabase)를, 없으면 내 컴퓨터의 data/pg 폴더를 쓴다.
// 로컬도 같은 Postgres 문법을 쓰므로 배포한 것과 똑같이 동작한다.
import fs from 'node:fs';
import path from 'node:path';
import { DATABASE_URL, DB_DIR, ROOT } from './config.js';

export let q, close;

if (DATABASE_URL) {
  const { default: pg } = await import('pg');
  const local = ['localhost', '127.0.0.1'].includes(new URL(DATABASE_URL).hostname);
  const ca = process.env.DATABASE_CA; // Supabase 인증서를 넣으면 서버 신원까지 검사한다. 없어도 통신은 암호화된다.
  const pool = new pg.Pool({
    connectionString: DATABASE_URL, max: 4, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 8_000,
    ssl: local ? false : ca ? { ca } : { rejectUnauthorized: false },
  });
  pool.on('error', (e) => console.error('db', e.message));
  q = async (sql, params) => (await pool.query(sql, params)).rows;
  close = () => pool.end();
} else {
  if (process.env.VERCEL) throw new Error('DATABASE_URL 환경변수를 설정하세요.');
  // 한 폴더를 두 프로그램이 동시에 열면 망가지므로 먼저 막는다
  const lock = `${DB_DIR}.lock`, alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  fs.mkdirSync(path.dirname(DB_DIR), { recursive: true });
  if (fs.existsSync(lock) && alive(Number(fs.readFileSync(lock, 'utf8')))) {
    console.error('축제 앱이 이미 실행 중입니다. 먼저 끈 뒤(Ctrl+C) 다시 하세요.'); process.exit(1);
  }
  fs.writeFileSync(lock, String(process.pid));
  process.on('exit', () => fs.rmSync(lock, { force: true }));
  const name = '@electric-sql/pglite'; // 내 컴퓨터에서만 쓴다. 배포 묶음에서는 vercel.json 의 excludeFiles 로 뺀다
  const { PGlite } = await import(name);
  const lite = await PGlite.create(DB_DIR);
  await lite.exec(fs.readFileSync(path.join(ROOT, 'sql', 'schema.sql'), 'utf8'));
  q = async (sql, params) => (await lite.query(sql, params)).rows;
  close = () => lite.close();
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await lite.close().catch(() => {}); process.exit(0); });
}
