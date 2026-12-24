// 눈이 내려 화면 바닥에 쌓이는 배경. 눈송이는 흰 상자 뒤에서 내리고, 쌓인 눈은 아래 메뉴 위에 얹힌다.
const sky = document.querySelector('#snow'), pile = document.querySelector('#pile'), a = sky.getContext('2d'), b = pile.getContext('2d');
const still = matchMedia('(prefers-reduced-motion: reduce)'), STEP = 4;
let W = 0, H = 0, P = 0, heap = [], flakes = [], last = 0, frame = 0;

const deep = () => (document.body.classList.contains('out') ? 54 : 26); // 로그인 화면에는 메뉴가 없어서 더 높이 쌓는다
const limit = (i) => deep() * (0.72 + 0.18 * Math.sin(i / 9) + 0.1 * Math.sin(i / 3.7 + 2));
const flake = (y = -10) => { const z = Math.random(); return { x: Math.random() * W, y, r: 1.2 + z * 2.4, v: 34 + z * 46, w: Math.random() * 6.3, s: 6 + Math.random() * 12 }; };

function size() {
  const k = Math.min(2, devicePixelRatio || 1), wide = innerWidth !== W;
  W = innerWidth; H = innerHeight; P = pile.clientHeight;
  for (const [c, x, h] of [[sky, a, H], [pile, b, P]]) { c.width = W * k; c.height = h * k; x.setTransform(k, 0, 0, k, 0, 0); }
  if (wide) {
    heap = Array.from({ length: Math.ceil(W / STEP) + 1 }, (_, i) => limit(i) * (still.matches ? 1 : 0.2));
    flakes = still.matches ? [] : Array.from({ length: Math.min(140, Math.round(W / 7)) }, () => flake(Math.random() * H));
  }
  drawPile();
}
function drawPile() {
  b.clearRect(0, 0, W, P); b.beginPath(); b.moveTo(-4, P + 4);
  heap.forEach((h, i) => b.lineTo(i * STEP, P - h)); b.lineTo(W + 4, P + 4);
  b.fillStyle = '#fff'; b.fill(); b.strokeStyle = '#b9c9e8'; b.lineWidth = 1.5; b.stroke(); // 흰 상자 위를 지날 때도 눈 언덕이 구분되게
}
function land(x) {
  const at = Math.round(x / STEP);
  for (let d = -4; d <= 4; d++) if (heap[at + d] < limit(at + d)) heap[at + d] += 2.6 * Math.exp(-d * d / 5);
}
function tick(now) {
  frame = requestAnimationFrame(tick);
  if (now - last < 32) return; // 배터리를 아끼려고 초당 30번만 그린다
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const floor = pile.getBoundingClientRect().bottom; let hit = false;
  a.clearRect(0, 0, W, H); a.fillStyle = '#fff';
  for (const f of flakes) {
    f.y += f.v * dt; f.w += dt; const x = f.x + Math.sin(f.w) * f.s;
    if (f.y > floor - (heap[Math.round(x / STEP)] ?? 0)) { land(x); hit = true; Object.assign(f, flake()); continue; }
    a.globalAlpha = 0.45 + f.r / 7; a.beginPath(); a.arc(x, f.y, f.r, 0, 6.3); a.fill();
  }
  if (hit) drawPile();
}
function run() { cancelAnimationFrame(frame); if (!document.hidden && !still.matches) { last = performance.now(); frame = requestAnimationFrame(tick); } }
addEventListener('resize', size); document.addEventListener('visibilitychange', run);
still.addEventListener('change', () => { W = 0; size(); a.clearRect(0, 0, innerWidth, H); run(); });
size(); run();
