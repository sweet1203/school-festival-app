// 비밀값 읽기. 로컬에서는 .env.local 을 처음 실행할 때 자동으로 만든다.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(ROOT, '.env.local');

if (!process.env.FESTIVAL_SECRET || !process.env.ADMIN_CODE) {
  if (process.env.VERCEL) throw new Error('FESTIVAL_SECRET 과 ADMIN_CODE 환경변수를 설정하세요.');
  if (!fs.existsSync(envFile)) {
    const admin = Array.from({ length: 10 }, () => randomInt(10)).join('');
    fs.writeFileSync(envFile, `FESTIVAL_SECRET=${randomBytes(32).toString('hex')}\nADMIN_CODE=${admin}\n`, { mode: 0o600 });
  }
  process.loadEnvFile(envFile);
}
export const SECRET = process.env.FESTIVAL_SECRET.trim();
export const ADMIN_CODE = process.env.ADMIN_CODE.trim();
export const DATABASE_URL = (process.env.DATABASE_URL ?? '').trim();
export const DB_DIR = process.env.DB_DIR || path.join(ROOT, 'data', 'pg');
