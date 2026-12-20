export const $ = (s, el = document) => el.querySelector(s);
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export async function api(path, body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' }); // 브라우저가 지난 결과를 보여주지 않게
  } catch { throw Object.assign(new Error('인터넷 연결을 확인하고 다시 해보세요.'), { status: 0 }); }
  const data = await res.json().catch(() => ({ error: '서버 응답을 읽을 수 없어요.' }));
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status });
  return data;
}
export const CROWD = ['여유', '보통', '혼잡'];
export function qrSvg(text) {
  const q = window.qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="QR 코드" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#000" d="${d}"/></svg>`;
}
