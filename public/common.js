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

/* ── 복면가왕: 학생 화면과 무대 화면이 함께 쓴다 ── */
export const FACES = [
  ['#1f6fd6', '#ffd331', 'M14 40C10 22 34 18 50 30 66 18 90 22 86 40 84 62 66 66 56 54 52 50 48 50 44 54 34 66 16 62 14 40z', 'M50 30V6M42 28L34 8M58 28L66 8'],
  ['#d92d24', '#ffe9e2', 'M16 26L28 34C40 28 60 28 72 34L84 26C92 46 80 66 62 60 54 56 46 56 38 60 20 66 8 46 16 26z', 'M16 26L10 10M84 26L90 10'],
  ['#12806a', '#ffd331', 'M12 34C30 26 40 34 50 34 60 34 70 26 88 34 88 56 72 64 60 56 54 50 46 50 40 56 28 64 12 56 12 34z', 'M12 34L4 20M88 34L96 20M50 34V16'],
  ['#e8730c', '#fff3d6', 'M18 12L34 30C44 26 56 26 66 30L82 12C90 40 80 62 64 58L50 72 36 58C20 62 10 40 18 12z', 'M50 72V64'],
];
export const mask = (i) => { const [c, d, body, deco] = FACES[i % FACES.length]; return `<svg class="mask" viewBox="0 0 100 78" aria-hidden="true"><path d="${deco}" stroke="${d}" stroke-width="6" stroke-linecap="round" fill="none"/><path d="${deco}" stroke="${c}" stroke-width="3" stroke-linecap="round" fill="none"/><path d="${body}" fill="${c}"/><ellipse cx="32" cy="43" rx="10" ry="6" fill="#17151d" transform="rotate(10 32 43)"/><ellipse cx="68" cy="43" rx="10" ry="6" fill="#17151d" transform="rotate(-10 68 43)"/><path d="M20 34Q32 27 43 35M80 34Q68 27 57 35" stroke="${d}" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`; };
// 라운드마다 몇 번째 가면부터 쓰는지. 휴대폰과 무대에서 같은 참가자가 같은 가면을 쓰게 한다
export const faceNo = (rounds) => { const at = new Map(); let k = 0; for (const r of rounds) { at.set(r.id, k); k += r.candidates.length; } return at; };
// 발표 차례. 결선에는 2위 표수까지 모두 올려서 2위와 표가 같은 사람이 먼저 떨어지는 일이 없게 하고, 나머지는 적은 표부터 같은 표끼리 함께 떨어진다
export function announce(candidates) {
  const total = candidates.reduce((n, c) => n + c.votes, 0), votes = candidates.map((c) => c.votes).sort((a, b) => b - a);
  const out = [...new Set(votes.filter((v) => v < votes[1]))].reverse().map((v) => candidates.filter((c) => c.votes === v).map((c) => c.id));
  return { total, out, finalists: candidates.filter((c) => c.votes >= votes[1]).map((c) => c.id), winners: total ? candidates.filter((c) => c.votes === votes[0]).map((c) => c.id) : [] };
}
