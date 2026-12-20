// Vercel에서 모든 /api 요청을 받는 입구. 실제 처리는 로컬 서버와 같은 lib/api.js 가 한다.
export { handle as default } from '../lib/api.js';
