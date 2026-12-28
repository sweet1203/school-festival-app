// 복면가왕 무대 화면. 관리자가 투표를 열고 닫으면 따라가고, 발표는 진행자가 한 단계씩 넘긴다.
// 우승 장면에 들어가는 순간 결과를 공개해서 학생 휴대폰이 무대보다 먼저 알려 주지 않는다.
import { $, api, esc, qrSvg, mask, faceNo, announce, FACES } from './common.js';
const body = document.body, cast = $('#cast');
let D = null, cur = null, manual = 0, show = null, scene = '', built = '', demo = false, live = false, timer = 0, lastGo = 0, seenTurnout = 0, told = false, toldRound = 0, busy = false;
const shown = new Set(); // 이 화면에서 우승까지 발표한 라운드

/* ── 소리: 파일 없이 브라우저가 만든다 ── */
let ac = null, out = null, noise = null, muted = false;
function audioOn() {
  if (ac) return ac.resume();
  ac = new AudioContext(); out = ac.createGain(); out.gain.value = muted ? 0 : 0.5; out.connect(ac.destination);
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function hit(at, vol, len = 0.12, freq = 190) { // 북
  if (!ac) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noise; f.type = 'lowpass'; f.frequency.value = freq * 6; g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + len);
  s.connect(f).connect(g).connect(out); s.start(at, Math.random() * 0.5, len); tone(at, freq, vol * 0.8, len * 1.4, 'sine', freq * 0.55);
}
function tone(at, freq, vol, len, type = 'triangle', to = freq) {
  if (!ac) return; const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, at + len); o.connect(g).connect(out); o.start(at); o.stop(at + len);
}
const now = () => ac?.currentTime ?? 0;
const sfx = {
  tick: () => tone(now(), 880, 0.12, 0.08), open: () => [523, 659, 784].forEach((f, i) => tone(now() + i * 0.12, f, 0.25, 0.4)),
  out: () => { hit(now(), 0.9, 0.5, 70); tone(now() + 0.1, 240, 0.25, 0.7, 'sawtooth', 90); },
  win: () => { const t = now(); hit(t, 1, 0.9, 60); [[0, 523], [0.16, 523], [0.32, 523], [0.48, 784], [0.86, 659], [1.04, 784], [1.22, 1047]].forEach(([d, f], i) => { const len = i === 6 ? 1.9 : 0.3; for (const k of [1, 1.26, 1.5]) tone(t + d, f * k, 0.13, len, 'sawtooth'); hit(t + d, 0.35, 0.12); }); },
};
/* 북 두구두구: 처음 8초 동안 빨라지고, 그 뒤로는 진행자 말이 들리게 작아진다 */
let rolling = 0;
function roll(on) {
  clearTimeout(rolling); if (!on) return;
  const from = performance.now(); let n = 0;
  (function next() { const p = Math.min(1, (performance.now() - from) / 8000), later = performance.now() - from > 9500; hit(now(), (later ? 0.12 : 0.16 + p * 0.3) * (n++ % 4 ? 0.7 : 1)); rolling = setTimeout(next, 170 - p * 105); })();
}

/* ── 꽃가루 ── */
const cv = $('#confetti'), cx = cv.getContext('2d'); let bits = [], raf = 0;
function confetti(on) {
  cancelAnimationFrame(raf); bits = []; cx.clearRect(0, 0, cv.width, cv.height); if (!on || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  cv.width = innerWidth; cv.height = innerHeight; const W = cv.width, H = cv.height, colors = [...FACES.map((f) => f[0]), '#ffffff'], from = performance.now(); let last = from;
  const add = (n, burst) => { for (let i = 0; i < n; i++) { const side = i % 2; bits.push({ x: burst ? (side ? W : 0) : Math.random() * W, y: burst ? H * 0.75 : -20, vx: burst ? (side ? -1 : 1) * W * (0.15 + Math.random() * 0.55) : (Math.random() - 0.5) * W * 0.06, vy: burst ? -H * (0.7 + Math.random() * 0.8) : H * 0.12, s: H * (0.008 + Math.random() * 0.012), a: Math.random() * 6, w: (Math.random() - 0.5) * 9, c: colors[i % colors.length] }); } };
  add(260, true);
  (function frame(t) {
    const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t; cx.clearRect(0, 0, W, H);
    if (t - from < 9000 && Math.random() < 0.5) add(2, false);
    bits = bits.filter((b) => b.y < H + 30);
    for (const b of bits) { b.vy = Math.min(b.vy + H * 0.9 * dt, H * 0.24); b.vx *= 1 - 0.9 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt; cx.save(); cx.translate(b.x, b.y); cx.rotate(b.a); cx.scale(1, Math.cos(b.a * 1.7)); cx.fillStyle = b.c; cx.fillRect(-b.s, -b.s * 0.6, b.s * 2, b.s * 1.2); cx.restore(); }
    if (bits.length || t - from < 9000) raf = requestAnimationFrame(frame);
  })(from);
}

/* ── 어느 라운드를 보여줄지 ── */
function choose(rounds) {
  const usable = rounds.filter((r) => r.candidates.length), open = usable.find((r) => r.status === 'open');
  if (open) { if (open.id !== cur) manual = 0; return open; }
  return usable.find((r) => r.id === manual) ?? usable.find((r) => r.id === cur && r.status === 'closed')
    ?? usable.findLast((r) => r.status === 'closed' && !r.revealed && !shown.has(r.id)) ?? usable.find((r) => r.status === 'ready') ?? usable.findLast((r) => r.revealed) ?? null;
}
const round = () => D?.rounds.find((r) => r.id === cur);
const li = (id) => cast.querySelector(`[data-id="${id}"]`);

function build(r) {
  const key = JSON.stringify([r?.id, r?.candidates.map((c) => [c.id, c.name, c.note])]); if (key === built) return; built = key;
  const at = r ? faceNo(D.rounds).get(r.id) : 0;
  const n = r?.candidates.length || 1; cast.style.setProperty('--n', n); cast.style.setProperty('--per', n > 5 ? Math.ceil(n / 2) : n); cast.classList.toggle('many', n > 5);
  cast.innerHTML = (r?.candidates ?? []).map((c, i) => `<li data-id="${c.id}" style="--i:${i}"><strong></strong><div class="face">${mask(at + i)}</div><div class="col"></div><b>${esc(c.name)}</b><span class="note">${esc(c.note)}</span></li>`).join('');
}

/* ── 장면 ── */
let beat = 0;
const say = (head, line = '') => { if ($('#head').textContent !== head) { const h = $('#head'), n = h.cloneNode(false); n.textContent = head; n.style.setProperty('--k', Math.min(1, 16 / head.length)); h.replaceWith(n); } $('#line').textContent = line; };
const photo = (on) => { body.classList.toggle('photo', on); $('#photo').textContent = on ? '사진 내리기' : '사진 띄우기'; $('#photo').setAttribute('aria-pressed', on); };
function enter(name) {
  if (scene === name) return false;
  photo(false);
  scene = body.dataset.scene = name; clearTimeout(beat); roll(false); confetti(false);
  for (const x of cast.children) { x.classList.remove('lit', 'now', 'champ'); if (!['out', 'duel', 'win'].includes(name)) x.classList.remove('out'); if (name !== 'duel') $('.col', x).style.height = '0'; }
  return true;
}
function render(sound = true) {
  const r = round(); $('#fest').textContent = D?.title ?? ''; build(r);
  if (!r) { enter('song'); say('복면가왕', '아직 준비된 라운드가 없어요'); return tools(); }
  if (r.status !== 'closed') show = null;
  if (r.status === 'ready') { enter('song'); say(r.title, '곧 투표를 시작합니다'); return tools(); }
  if (r.status === 'open') { if (enter('open')) { seenTurnout = 0; if (sound) sfx.open(); } say(r.title, '지금 투표하세요!'); count(r.turnout); return tools(); }
  if (show?.id !== r.id) { // 막 마감됐거나, 마감된 라운드를 골랐다
    const a = announce(r.candidates); show = { id: r.id, ...a, steps: a.winners.length ? ['count', ...a.out, 'duel', 'win'] : ['count', 'none'], at: 0 };
    if (r.revealed) show.at = show.steps.length - 1, sound = false; // 이미 공개한 라운드는 결과부터
    act(r, sound);
  }
  tools();
}
function act(r, sound = true) {
  const step = show.steps[show.at], names = (ids) => ids.map((id) => r.candidates.find((c) => c.id === id).name);
  cast.style.setProperty('--f', show.finalists.length); cast.style.setProperty('--c', show.winners.length);
  if (step === 'count') { enter('count'); say('개표 중', `${r.title}, ${show.total}명이 투표했어요`); roll(sound); sweep([...cast.children]); }
  else if (step === 'none') { enter('idle'); say(r.title, '투표한 사람이 없어요'); }
  else if (Array.isArray(step)) {
    scene = ''; enter('out'); const done = show.steps.slice(1, show.at + 1).flat();
    for (const x of cast.children) x.classList.toggle('out', done.includes(+x.dataset.id));
    for (const id of step) li(id).classList.add('now'); say(`${names(step).join(', ')} 탈락`, `남은 가면 ${r.candidates.length - done.length}개`); if (sound) sfx.out();
  } else if (step === 'duel') {
    enter('duel'); for (const x of cast.children) x.classList.toggle('out', !show.finalists.includes(+x.dataset.id));
    say('마지막 대결', '과연 우승 가면은?'); roll(sound); race();
  } else {
    enter('win'); shown.add(r.id); const top = Math.max(...r.candidates.map((c) => c.votes));
    say(`${names(show.winners).join(', ')} ${show.winners.length > 1 ? '공동 우승!' : '승리!'}`, `${r.title}, ${show.total}명 투표`);
    for (const c of r.candidates) { const x = li(c.id); x.classList.remove('out'); x.classList.toggle('champ', show.winners.includes(c.id)); $('strong', x).textContent = `${Math.round(c.votes / show.total * 1000) / 10}%`; const col = $('.col', x); requestAnimationFrame(() => (col.style.height = `calc(var(--u)*${(c.votes / top * 9.5).toFixed(2)})`)); }
    if (sound) sfx.win(); confetti(sound); publish();
  }
}
function sweep(list) { // 조명이 처음엔 천천히, 점점 빠르게. 같은 자리에 두 번 머물지 않는다
  const from = performance.now(); let last = -1;
  (function next() {
    let i = Math.floor(Math.random() * list.length); if (i === last) i = (i + 1) % list.length; last = i;
    const p = Math.min(1, (performance.now() - from) / 8000), ms = 900 - p * 480, b = list[i].getBoundingClientRect();
    body.style.setProperty('--slide', `${ms * 0.7}ms`); body.style.setProperty('--x', `${b.left + b.width / 2}px`);
    list.forEach((x, k) => x.classList.toggle('lit', k === i)); sfx.tick(); beat = setTimeout(next, ms);
  })();
}
function race() { // 결과와 상관없는 연출이라 숫자는 보여주지 않는다
  const from = performance.now(), cols = show.finalists.map((id) => $('.col', li(id)));
  (function next() { const p = Math.min(1, (performance.now() - from) / 7000); for (const c of cols) c.style.height = `calc(var(--u)*${(2 + p * 8 + Math.random() * 3.5).toFixed(2)})`; beat = setTimeout(next, 480); })();
}
function count(n) {
  const el = $('#turnout'); if (n === seenTurnout && el.textContent === String(n)) return;
  const from = Math.min(seenTurnout, n), t0 = performance.now(); seenTurnout = n;
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); if (n > from) sfx.tick();
  (function step() { if (seenTurnout !== n) return; const p = Math.min(1, (performance.now() - t0) / 1200); el.textContent = Math.round(from + (n - from) * (1 - (1 - p) ** 3)); if (p < 1) requestAnimationFrame(step); })();
}
async function publish() { // 인터넷이 잠깐 끊겨도 다음 확인 때 다시 시도한다
  const r = round(); if (!r || r.revealed || r.status !== 'closed' || demo) return;
  try { await api('admin/round-reveal', { id: r.id }); r.revealed = true; tools(); } catch { tools('학생 휴대폰에 아직 공개하지 못했어요. 다시 시도합니다.'); }
}

/* 대기 중인 라운드로 넘어가면 투표를 시작하기 전에도 학생 화면에 그 대결을 띄운다 */
async function tell() {
  const r = round(); if (demo || r?.status !== 'ready' || toldRound === r.id) return;
  await api('admin/stage-round', { id: r.id }); toldRound = r.id;
}

/* ── 진행 ── */
async function next() {
  if (!live || busy || performance.now() - lastGo < 700) return; lastGo = performance.now();
  if (body.classList.contains('photo')) return photo(false); // 띄워 둔 사진부터 내린다
  const r = round(); if (r?.status !== 'closed' || !show) return;
  if (show.at < show.steps.length - 1) { show.at++; act(r); return tools(); }
  if (demo) advance();
  else if (D.rounds.some((x) => !x.candidates.length)) {
    busy = true;
    try { await api('admin/stage-fill', {}); D = await api('admin/stage'); } catch { return tools('연결이 끊겼어요. 다시 눌러 주세요.'); } finally { busy = false; }
  }
  shown.add(r.id); manual = 0; cur = null; show = null; const c = choose(D.rounds); // 다음 라운드 대기 화면으로
  if (c && c.id !== r.id && c.status === 'ready') { cur = c.id; render(); tell().catch(() => {}); } else { cur = r.id; show = { id: r.id, ...announce(r.candidates), steps: ['win'], at: 0 }; tools(D.rounds.some((x) => !x.candidates.length) ? '동점이라 다음 라운드가 비어 있어요. 관리자 화면에서 참가자를 넣은 뒤 다시 눌러 주세요.' : '마지막 라운드예요.'); }
}
function back() { const r = round(); if (!live || !show || show.at < 1 || ['win', 'none'].includes(show.steps[show.at])) return; show.at--; act(r); tools(); }
const label = (s) => (s === 'count' ? '개표' : s === 'duel' ? '마지막 대결' : s === 'win' ? '우승 발표' : s === 'none' ? '결과' : '탈락 발표');
function tools(note = '') {
  const r = round(), go = $('#go'), more = show && show.at < show.steps.length - 1;
  go.textContent = !r ? '라운드 없음' : r.status === 'ready' ? '투표 시작' : r.status === 'open' ? '투표 마감' : more ? `다음: ${label(show.steps[show.at + 1])}` : '다음 라운드'; go.disabled = !r;
  $('#hint').textContent = note || (r?.status === 'closed' && more && show.steps[show.at + 1] === 'win' ? '누르면 학생 휴대폰에도 공개됩니다' : '');
  const list = (D?.rounds ?? []).filter((x) => x.candidates.length), html = list.map((x) => `<option value="${x.id}">${esc(x.title)}</option>`).join('');
  const pick = $('#pick'); if (pick.dataset.html !== html) { pick.innerHTML = html; pick.dataset.html = html; } if (r) pick.value = r.id;
  pick.disabled = r?.status === 'open'; $('#photo').hidden = scene === 'song'; // 노래하는 동안에는 이미 떠 있다
}
async function status(value) {
  const r = round(); if (value === 'closed' && !confirm('투표를 마감할까요?')) return;
  if (demo) { r.status = value; if (value === 'closed') for (let i = 0; i < r.turnout; i++) r.candidates[Math.floor(Math.random() ** 1.4 * r.candidates.length)].votes++; return render(); }
  try { await api('admin/round-status', { id: r.id, status: value }); await poll(); } catch (e) { tools(e.message); }
}
async function poll() {
  clearTimeout(timer);
  if (demo) { const r = round(); if (r?.status === 'open' && r.turnout < 480) r.turnout += Math.floor(Math.random() * 45); render(); } else {
    try { if (!told) { await api('admin/stage-start', {}); told = true; } D = await api('admin/stage'); cur = choose(D.rounds)?.id ?? null; render(); if (scene === 'win') publish(); await tell(); } catch (e) { if (e.status === 401) return ask(); tools('연결이 끊겼어요. 자동으로 다시 연결합니다.'); }
  }
  timer = setTimeout(poll, 2000);
}
function rehearse() {
  const names = ['춤추는 선인장', '달빛 고양이', '우주 붕어빵', '노래하는 우산'], mk = (id, title, list) => ({ id, title, status: 'ready', revealed: false, turnout: 0, candidates: list.map((name, i) => ({ id: id * 10 + i, name, note: '', votes: 0 })) });
  const real = D?.rounds.some((r) => r.candidates.length) && D.rounds; // 로그인했으면 등록된 대진표를 베껴서 쓴다. 진짜 투표는 건드리지 않는다
  demo = true; D = { title: '연습', rounds: real ? real.map((r) => ({ ...r, status: 'ready', revealed: false, turnout: 0, candidates: r.candidates.map((c) => ({ ...c, votes: 0 })) })) : [mk(1, '연습 1라운드', names), mk(2, '연습 2라운드', names.slice(1, 3))] };
  cur = D.rounds.find((r) => r.candidates.length).id;
}
/* 연습에서 비어 있는 2라운드와 결승은 이긴 가면으로 채운다: 2라운드는 첫째와 둘째 대결, 결승은 2라운드와 셋째 대결(부전승) */
function advance() {
  if (D.rounds.length !== 5) return;
  for (const [to, from] of [[3, [0, 1]], [4, [3, 2]]]) {
    const r = D.rounds[to], src = from.map((i) => D.rounds[i]);
    if (!r.candidates.length && src.every((x) => x.status === 'closed' && x.candidates.length)) r.candidates = src.map((x, i) => ({ id: -(to * 10 + i), name: x.candidates.reduce((a, b) => (b.votes > a.votes ? b : a)).name, note: '', votes: 0 }));
  }
}
function begin() {
  live = true; audioOn(); $('#cover').hidden = true; $('#demo').hidden = !demo; full(true); navigator.wakeLock?.request('screen').catch(() => {});
  $('#qr').innerHTML = qrSvg(`${location.origin}/#vote`); $('#host').textContent = location.host; built = scene = ''; show = null; poll(); awake();
}
const full = (on) => { const p = on ? document.documentElement.requestFullscreen?.() : document.exitFullscreen?.(); p?.catch(() => {}); };
let idle = 0; function awake() { body.classList.remove('still'); clearTimeout(idle); idle = setTimeout(() => live && body.classList.add('still'), 3000); }
function ask() { live = false; clearTimeout(timer); $('#cover').hidden = false; $('#login').hidden = false; $('#ready').hidden = true; }
async function check() { try { D = await api('admin/stage'); $('#login').hidden = true; $('#ready').hidden = false; $('#error').textContent = ''; $('#start').focus(); } catch (e) { if (e.status === 401) ask(); else $('#error').textContent = e.message; } }

$('#login').addEventListener('submit', async (e) => { e.preventDefault(); try { await api('staff/login', { code: $('#code').value }); $('#code').value = ''; await check(); if (!$('#login').hidden) $('#error').textContent = '관리자 코드로 로그인해 주세요.'; } catch (err) { $('#error').textContent = err.message; } });
$('#start').addEventListener('click', () => { demo = false; cur = null; begin(); });
$('#try').addEventListener('click', () => { rehearse(); begin(); });
$('#go').addEventListener('click', () => { const s = round()?.status; if (s === 'ready') status('open'); else if (s === 'open') status('closed'); else next(); });
$('#pick').addEventListener('change', (e) => { manual = cur = Number(e.target.value); show = null; scene = ''; render(false); e.target.blur(); });
$('#sound').addEventListener('click', (e) => { muted = !muted; if (out) out.gain.value = muted ? 0 : 0.5; e.target.textContent = muted ? '소리 꺼짐' : '소리 켜짐'; e.target.setAttribute('aria-pressed', !muted); });
$('#photo').addEventListener('click', () => photo(!body.classList.contains('photo')));
$('#full').addEventListener('click', () => full(!document.fullscreenElement));
$('#quit').addEventListener('click', () => location.reload());
$('#bar').addEventListener('click', () => document.activeElement?.tagName === 'BUTTON' && document.activeElement.blur());
addEventListener('keydown', (e) => {
  if (!live || e.repeat || e.target.closest('#bar, input')) return;
  if ([' ', 'Enter', 'ArrowRight', 'PageDown'].includes(e.key)) { e.preventDefault(); next(); } else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); back(); }
});
addEventListener('click', (e) => { if (live && !e.target.closest('#bar, #cover')) next(); });
addEventListener('pointermove', awake); addEventListener('focusin', awake);
document.addEventListener('visibilitychange', () => { if (live && !document.hidden) { navigator.wakeLock?.request('screen').catch(() => {}); poll(); } });
check();
