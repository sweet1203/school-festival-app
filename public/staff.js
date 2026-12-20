import { $, api, qrSvg, esc, CROWD } from './common.js';
const main = $('#main'); let shown = '', timer = 0;
export function loginForm(title) {
  main.innerHTML = `<h1>${title}</h1><p>받은 운영 코드를 입력하세요.</p><form id="login"><label for="code">운영 코드</label><input id="code" name="code" inputmode="numeric" autocomplete="off" required><p class="error" role="alert"></p><button class="btn wide">들어가기</button></form>`;
}
main.addEventListener('submit', async (e) => {
  e.preventDefault();
  try { const r = await api('staff/login', { code: $('#code').value }); if (r.role === 'admin') location.href = '/admin'; else tick(); } catch (err) { $('.error').textContent = err.message; }
});
async function tick() {
  clearTimeout(timer);
  let d;
  try { d = await api('staff'); } catch (e) {
    if (e.status === 401) { shown = ''; return loginForm('부스 담당'); }
    // 연결이 끊기면 지난 코드를 계속 보여주지 않는다
    shown = ''; main.innerHTML = `<h1>연결이 끊겼어요</h1><p>${esc(e.message)} 자동으로 다시 연결합니다.</p>`; timer = setTimeout(tick, 3000); return;
  }
  if (shown !== d.code) {
    shown = d.code;
    main.innerHTML = `<h1 class="center">${esc(d.name)}</h1>${qrSvg(`${location.origin}/#s=${d.id}.${d.code}`)}<p class="big" id="now">${d.code.slice(0, 3)} ${d.code.slice(3)}</p><div class="time"><i></i></div>
      <p class="center">체험을 마친 학생에게만 보여주세요. 코드는 1분마다 바뀝니다.</p><p class="center">지금까지 <b id="count"></b>명 참여</p>
      <h2>지금 우리 부스는</h2><div class="pick">${CROWD.map((t, i) => `<button type="button" data-crowd="${i}">${t}</button>`).join('')}</div><p class="error" role="alert"></p><button type="button" class="btn wide line" id="out">나가기</button>`;
  }
  $('#count').textContent = d.count;
  for (const b of main.querySelectorAll('[data-crowd]')) b.setAttribute('aria-pressed', Number(b.dataset.crowd) === d.crowd);
  const bar = $('.time i'); bar.style.transition = 'none'; bar.style.width = `${d.left / d.window * 100}%`; bar.offsetWidth; bar.style.transition = `width ${d.left}ms linear`; bar.style.width = '0%';
  timer = setTimeout(tick, Math.min(10_000, d.left + 150));
}
main.addEventListener('click', async (e) => {
  const c = e.target.closest('[data-crowd]');
  if (c) { try { await api('staff/crowd', { crowd: Number(c.dataset.crowd) }); tick(); } catch (err) { $('.error').textContent = err.message; } }
  if (e.target.id === 'out') { await api('staff/logout', {}); tick(); }
});
navigator.wakeLock?.request('screen').catch(() => {}); // 화면이 꺼지지 않게
document.addEventListener('visibilitychange', () => { if (!document.hidden) { navigator.wakeLock?.request('screen').catch(() => {}); tick(); } });
tick();
