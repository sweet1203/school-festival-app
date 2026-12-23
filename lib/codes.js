// 개인 코드·부스 코드·로그인 토큰. 코드는 저장하지 않고 비밀값에서 계산한다.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { SECRET } from './config.js';

const mac = (text) => createHmac('sha256', SECRET).update(text).digest();
const digits = (text, n) => String(mac(text).readUIntBE(0, 6) % 10 ** n).padStart(n, '0');

export const same = (a, b) => {
  const x = mac(`cmp:${a}`), y = mac(`cmp:${b}`);
  return timingSafeEqual(x, y);
};

export const WINDOW = 60_000; // 부스 코드가 바뀌는 간격
// 비밀번호 4자리. 엑셀에서 맨 앞 0이 사라지지 않도록 1000~9999 안에서 만든다.
export const studentPin = (id, issue) => String(1000 + (mac(`pin:${id}:${issue}`).readUIntBE(0, 6) % 9000));
// 선생님들이 함께 쓰는 비밀번호. 관리자가 직접 정하지 않으면 이 6자리를 쓴다
export const teacherPin = (issue) => String(100000 + (mac(`teacher:${issue}`).readUIntBE(0, 6) % 900000));
export const staffCode = (boothId) => digits(`staff:${boothId}`, 8);
export const printCode = (boothId) => digits(`print:${boothId}`, 8); // 비상용 인쇄 QR
export const boothCode = (boothId, now = Date.now(), back = 0) =>
  digits(`booth:${boothId}:${Math.floor(now / WINDOW) - back}`, 6);

export function makeToken(role, sub, issue = 0, days = 3) {
  const body = Buffer.from(JSON.stringify([role, sub, issue, Date.now() + days * 864e5])).toString('base64url');
  return `${body}.${mac(`token:${body}`).toString('base64url')}`;
}
export function readToken(token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig || !same(sig, mac(`token:${body}`).toString('base64url'))) return null;
  const [role, sub, issue, exp] = JSON.parse(Buffer.from(body, 'base64url'));
  return exp > Date.now() ? { role, sub, issue } : null;
}
