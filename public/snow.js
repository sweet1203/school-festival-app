// 눈이 내려 화면 바닥에 쌓이는 배경. 눈송이는 흰 상자 앞으로도 지나가서 흰색 대신 옅은 하늘빛으로 그리고, 쌓인 눈은 아래 메뉴 위에 얹힌다.
const sky = document.querySelector('#snow'), pile = document.querySelector('#pile'), a = sky.getContext('2d'), b = pile.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)'), STEP = 4; // 움직임 줄이기나 절전 모드인 휴대폰에서는 멈추지 않고 적게, 천천히 내린다
const GAP = 14, BLOW = 6; // 잔잔한 시간과 바람 부는 시간(초). 더하면 20초마다 한 번 분다
let clock = GAP - 6, side = 1, puffs = []; // 처음에는 6초 뒤에 한 번 분다
let W = 0, H = 0, P = 0, heap = [], flakes = [], last = 0, frame = 0;

const deep = () => (document.body.classList.contains('out') ? 54 : 26); // 로그인 화면에는 메뉴가 없어서 더 높이 쌓는다
const limit = (i) => deep() * (0.72 + 0.18 * Math.sin(i / 9) + 0.1 * Math.sin(i / 3.7 + 2));
const flake = (y = -10) => { const z = Math.random(); return { x: Math.random() * W, y, r: 1.6 + z * 2.8, v: (38 + z * 50) * (calm.matches ? 0.45 : 1), w: Math.random() * 6.3, s: calm.matches ? 0 : 6 + Math.random() * 12 }; };

function size() {
  const k = Math.min(2, devicePixelRatio || 1), wide = innerWidth !== W;
  W = innerWidth; H = innerHeight; P = pile.clientHeight;
  for (const [c, x, h] of [[sky, a, H], [pile, b, P]]) { c.width = W * k; c.height = h * k; x.setTransform(k, 0, 0, k, 0, 0); }
  if (wide) {
    heap = Array.from({ length: Math.ceil(W / STEP) + 1 }, (_, i) => limit(i) * 0.25);
    flakes = Array.from({ length: Math.min(140, Math.round(W / (calm.matches ? 16 : 8))) }, () => flake(Math.random() * H));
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
// 지금 바람의 세기(0~1). 서서히 세졌다가 잦아든다
function gust(dt) {
  clock += dt; if (clock >= GAP + BLOW) { clock = 0; side = -side; }
  return clock < GAP ? 0 : Math.sin(((clock - GAP) / BLOW) * Math.PI) ** 2;
}
// 트리와 눈사람 모자가 바람 방향으로 기울며 떨린다. data-sway는 '중심 x, 중심 y, 기우는 각도'
const swaying = [...document.querySelectorAll('[data-sway]')].map((el) => [el, ...el.dataset.sway.split(' ').map(Number)]);
let bent = false;
function sway(g) {
  if (!g && !bent) return; bent = g > 0;
  swaying.forEach(([el, x, y, deg], i) => el.setAttribute('transform', `rotate(${(side * g * deg * (0.75 + 0.45 * Math.sin(clock * (calm.matches ? 4 : 8) + i * 1.3))).toFixed(2)} ${x} ${y})`));
}
// 쌓인 눈이 바람에 깎여 날아오른다
function puff(g, floor) {
  for (let n = calm.matches ? 1 : 3; n--;) {
    const i = Math.floor(Math.random() * heap.length); if (Math.random() > g || heap[i] < 6 || puffs.length > 90) continue;
    puffs.push({ x: i * STEP, y: floor - heap[i], r: 1 + Math.random() * 2, u: 0.5 + Math.random() * 0.7, up: 25 + Math.random() * 45, life: 1.6 });
    for (let d = -3; d <= 3; d++) if (heap[i + d]) heap[i + d] = Math.max(4, heap[i + d] - 0.5);
  }
}
// 바람에 날릴 때 눈송이 뒤로 남는 짧은 꼬리
function trail(x, y, r, dx, dy) { a.globalAlpha *= 0.55; a.beginPath(); a.moveTo(x, y - r); a.lineTo(x - dx, y - dy); a.lineTo(x, y + r); a.fill(); }
function tick(now) {
  frame = requestAnimationFrame(tick);
  if (now - last < 32) return; // 배터리를 아끼려고 초당 30번만 그린다
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  const floor = pile.getBoundingClientRect().bottom; let hit = false;
  const g = gust(dt), wind = side * g * (calm.matches ? 240 : 520);
  a.clearRect(0, 0, W, H); a.fillStyle = '#d2e0f9';
  for (const f of flakes) {
    const near = 0.45 + f.r / 5; // 큰 눈송이일수록 가까이 있어서 더 빨리 날린다
    const fall = f.v * (1 + g * 0.8); // 바람이 불어도 위로 뜨지 않고, 내려오던 그대로 비스듬히 날린다
    f.w += dt * (1 - g); f.x += wind * near * dt; f.y += fall * dt;
    if (f.x < -20) f.x += W + 40; else if (f.x > W + 20) f.x -= W + 40;
    const x = f.x + Math.sin(f.w) * f.s;
    if (f.y > floor - (heap[Math.round(x / STEP)] ?? 0)) { land(x); hit = true; Object.assign(f, flake()); continue; }
    a.globalAlpha = 0.6 + f.r / 12; a.beginPath(); a.arc(x, f.y, f.r, 0, 6.3); a.fill();
    if (g > 0.1) trail(x, f.y, f.r, wind * near * 0.055, fall * 0.055);
  }
  sway(g);
  if (g > 0.15) { puff(g, floor); hit = true; }
  puffs = puffs.filter((p) => {
    p.life -= dt; p.x += (wind * p.u + side * 30) * dt; p.y -= p.up * dt; p.up = Math.max(0, p.up - 40 * dt);
    if (p.life <= 0) return false;
    a.globalAlpha = Math.min(0.9, p.life); a.beginPath(); a.arc(p.x, p.y, p.r, 0, 6.3); a.fill(); trail(p.x, p.y, p.r, wind * p.u * 0.05, -p.up * 0.05); return true;
  });
  if (hit) drawPile();
}
function run() { cancelAnimationFrame(frame); if (!document.hidden) { last = performance.now(); frame = requestAnimationFrame(tick); } }
addEventListener('resize', size); document.addEventListener('visibilitychange', run);
calm.addEventListener('change', () => { W = 0; size(); });
size(); run();
