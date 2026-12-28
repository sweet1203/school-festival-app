import { $, api, qrSvg, esc } from './common.js';
const main = $('#main'); let D = null, edit = null, found = null, msgTimer = 0;
const say = (t) => { const m = $('#msg'); m.textContent = t; m.hidden = false; clearTimeout(msgTimer); msgTimer = setTimeout(() => (m.hidden = true), 5000); };
const field = (n, label, v = '', more = '') => `<div><label for="f-${n}">${label}</label><input id="f-${n}" name="${n}" value="${esc(v)}" ${more}></div>`;
const area = (n, label, v = '') => `<div><label for="f-${n}">${label}</label><textarea id="f-${n}" name="${n}" rows="3">${esc(v)}</textarea></div>`;
const tail = (kind) => `<p><button class="btn">저장</button> <button type="button" class="sm" data-do="cancel">취소</button>${edit.id ? ` <button type="button" class="sm" data-do="delete" data-kind="${kind}" data-id="${edit.id}">삭제</button>` : ''}</p>`;
const forms = {
  booth: (b) => `<form data-form="booth"><div class="grid2">${field('name', '부스 이름', b.name, 'required maxlength=20')}${field('short', '도장 글자 (3자)', b.short, 'required maxlength=3')}${field('club', '운영 동아리', b.club)}${field('place', '장소', b.place, 'required')}</div>${area('about', '소개', b.about)}
    <div class="grid2"><div><label for="f-zone">지도 구역</label><select id="f-zone" name="zone">${[['g1', '1학년 교실'], ['g2', '2학년 교실'], ['etc', '그 밖의 장소']].map(([k, t]) => `<option value="${k}" ${b.zone === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>${field('row', '줄', b.row ?? 1, 'type=number min=1 max=6')}${field('col', '가로 시작 칸 (1~12)', b.col ?? 1, 'type=number min=1 max=12')}${field('span', '너비 (칸)', b.span ?? 3, 'type=number min=1 max=12')}</div>${tail('booth')}</form>`,
  act: (a) => `<form data-form="act"><div class="grid2">${field('title', '제목', a.title, 'required')}${field('team', '팀 정보 (반, 학년)', a.team)}<div><label for="f-kind">종류</label><select id="f-kind" name="kind">${[['act', '공연'], ['raffle', '행운권 추첨'], ['vote', '복면가왕']].map(([k, t]) => `<option value="${k}" ${a.kind === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>${field('draws', '추첨이면 뽑을 인원', a.draws || 1, 'type=number min=1 max=100')}
    ${field('part', '부', a.part ?? '2부')}${field('num', '공연 번호', a.num)}${field('ord', '나오는 차례 (작을수록 먼저)', a.ord ?? Math.max(0, ...D.acts.map((x) => x.ord)) + 10, 'type=number min=0 max=9999')}${field('start', '시작 시간 (선택)', a.start, 'type=time')}</div>${area('about', '소개', a.about)}${tail('act')}</form>`,
  round: (r) => `<form data-form="round">${field('title', '라운드 이름', r.title, 'required')}${area('candidates', '참가자 (한 줄에 한 명, 가면 이름 | 소개)', (r.candidates ?? []).map((c) => `${c.name} | ${c.note}`).join('\n'))}${tail('round')}</form>`,
};
const form = (kind, id) => (edit?.kind === kind && edit.id === id ? forms[kind](D[`${kind}s`].find((x) => x.id === id) ?? {}) : '');
const btn = (act, text, data = '', cls = '') => `<button type="button" class="sm ${cls}" data-do="${act}" ${data}>${text}</button>`;

const teacherUrl = () => `${location.origin}/t/${D.teacher.pin}`;
function draw() {
  const s = D.settings, st = D.stats;
  main.innerHTML = `<h1>축제 관리</h1>
  <div class="figures"><span><b>${st.students}</b>등록 학생</span><span><b>${st.joined}</b>로그인한 학생</span><span><b>${st.stamps}</b>전체 스탬프</span><span><b>${st.entrants}</b>행운권 추첨 대상</span></div>
  <section><h2>복면가왕 투표</h2><p>새 라운드를 시작하면 진행 중이던 라운드는 자동으로 마감됩니다. 득표수는 공개하기 전까지 이 화면에서만 보여요.</p>
    <p><a class="btn go" href="/screen" target="_blank">무대 화면 열기</a></p><p>강당 스크린에는 무대 화면만 띄워 주세요. 무대에서 우승자가 나오는 순간 학생 휴대폰에도 공개되니, 무대 화면을 쓸 때는 여기서 ‘결과 공개’를 누르지 않아도 됩니다.</p>
    ${D.rounds.map((r) => `<div class="item"><div><b>${esc(r.title)}, ${{ ready: '시작 전', open: '투표 중', closed: r.revealed ? '결과 공개됨' : '마감' }[r.status]}${r.turnout ? ` · ${r.turnout}명 투표${r.teachers ? ` (선생님 ${r.teachers}명)` : ''}` : ''}</b><small>${r.candidates.map((c) => `${esc(c.name)} ${c.votes}표`).join(' / ') || '참가자를 넣어 주세요'}</small></div>
      ${r.status === 'open' ? btn('status', '투표 마감', `data-id="${r.id}" data-status="closed"`, 'go') : r.revealed ? '' : btn('status', r.status === 'closed' ? '다시 열기' : '투표 시작', `data-id="${r.id}" data-status="open"`, r.status === 'ready' ? 'go' : '')}
      ${r.status === 'closed' && !r.revealed ? btn('reveal', '결과 공개', `data-id="${r.id}"`, 'go') : ''}${btn('edit', '수정', `data-kind="round" data-id="${r.id}"`)}</div>${form('round', r.id)}`).join('')}
    <p>${btn('edit', '라운드 추가', 'data-kind="round" data-id="0"')}</p>${form('round', 0)}</section>
  <section><h2>무대 진행</h2><p>지금 순서를 바꾸면 학생 화면에도 바로 표시됩니다. 행운권 추첨 순서와 당첨자는 이 화면에만 보이고 학생·선생님 화면에는 나오지 않아요. 학생에게는 추첨까지 남은 스탬프 개수만 보여요. 당첨자는 직접 불러 주세요.</p>
    <p>${btn('next', '다음 순서로 넘기기', '', 'go')} ${s.currentAct !== '0' ? btn('current', '진행 표시 끄기', 'data-id="0"') : ''}</p>
    <div class="acts40">${D.acts.map((a) => { const won = D.winners.filter((w) => w.act === a.id && !w.absent).length; return `<div class="item ${a.id === Number(s.currentAct) ? 'on' : ''}"><div><b>${esc(a.num ? `${a.num}. ` : '')}${esc(a.title)}</b><small>${esc([a.part, a.start, a.team, a.kind === 'raffle' ? `${a.draws}명 추첨, ${won}명 뽑음` : ''].filter(Boolean).join(' / '))}</small></div>${a.kind === 'raffle' ? btn('raffle', '추첨 화면', `data-id="${a.id}"`, 'go') : ''}${a.id === Number(s.currentAct) ? '' : btn('current', '지금 순서', `data-id="${a.id}"`)}${btn('edit', '수정', `data-kind="act" data-id="${a.id}"`)}</div>${form('act', a.id)}`; }).join('')}</div>
    <p>${btn('edit', '순서 추가', 'data-kind="act" data-id="0"')}</p>${form('act', 0)}</section>
  <section><h2>학생 찾기</h2><form data-form="find" class="inline"><input id="find" name="id" inputmode="numeric" placeholder="학번" aria-label="학번" required><button class="btn">확인</button></form>
    ${found ? `<div class="item"><div><b>${esc(found.id)} ${esc(found.nick ?? '(닉네임 없음)')}</b><small>비밀번호 ${found.pin} / 스탬프 ${found.count}개${found.locked ? ' / 비밀번호를 여러 번 틀려 잠김' : ''}</small></div>${found.locked ? btn('unlock', '잠금 풀기', `data-id="${found.id}"`, 'go') : ''}${found.nick ? btn('nick-clear', '닉네임 지우기', `data-id="${found.id}"`) : ''}${btn('reissue', '비밀번호 새로 발급', `data-id="${found.id}"`)}${found.nick || found.count ? '' : btn('student-delete', '학번 지우기', `data-id="${found.id}"`)}</div>` : ''}
    <p>${btn('nicks', '닉네임 전체 보기')}</p></section>
  <section><h2>선생님 공통 아이디</h2><p>여러 선생님이 동시에 쓸 수 있습니다. 부스 현황과 공연 순서를 보고, 복면가왕에 휴대폰마다 라운드별로 한 번 투표해요. 스탬프는 찍을 수 없습니다.</p>
    <div class="item"><div><b>아이디 ${esc(D.teacher.id)} / 비밀번호 ${D.teacher.pin}</b><small>접속 주소 ${esc(location.origin)}/#teacher</small></div>${btn('teacher-reissue', '비밀번호 새로 발급')}</div>
    <div class="item"><div><b>바로 들어가는 링크</b><small>${esc(teacherUrl())}<br>누르면 아이디와 비밀번호 없이 들어가요. 선생님께만 보내 주세요.</small></div>${btn('teacher-link', '링크 복사')}</div>
    <form data-form="teacher-reissue" class="inline"><input name="pin" inputmode="numeric" autocomplete="off" maxlength="8" pattern="[0-9]{6,8}" aria-label="새 선생님 비밀번호" placeholder="직접 정하기 (숫자 6~8자리)" required><button class="btn">바꾸기</button></form>
    <p class="fine">선생님 표도 학생 표와 똑같이 한 표로 더해집니다. 비밀번호가 학생에게 알려지면 여러 번 투표할 수 있으니 선생님께만 알려 주세요. 비밀번호를 바꾸면 들어와 있던 선생님은 모두 로그아웃되고, 전에 보낸 링크도 쓸 수 없게 됩니다.</p></section>
  <section><h2>부스</h2>${D.booths.map((b) => `<div class="item"><div><b>${esc(b.name)}</b><small>${esc(b.place)} / ${b.count}명 / 담당 코드 ${b.staffCode}</small></div>${btn('edit', '수정', `data-kind="booth" data-id="${b.id}"`)}</div>${form('booth', b.id)}`).join('')}<p>${btn('edit', '부스 추가', 'data-kind="booth" data-id="0"')} ${btn('posters', '비상용 QR 인쇄')}</p>${form('booth', 0)}</section>
  <section><h2>기본 설정</h2><form data-form="settings"><div class="grid2">${field('title', '축제 이름', s.title, 'required')}${field('date', '날짜와 장소', s.date, 'placeholder="예: 1월 5일 화요일"')}${field('goal', '추첨에 필요한 스탬프', s.goal, 'type=number min=1 max=99')}</div>${area('notice', '알림', s.notice)}${area('blocked', '닉네임에 추가로 금지할 말 (쉼표로 구분)', s.blocked)}
    <label class="check"><input type="checkbox" name="allowPrint" ${s.allowPrint === '1' ? 'checked' : ''}>비상용 인쇄 QR 허용 (사진으로 공유될 수 있어 필요할 때만 켜세요)</label><p><button class="btn">저장</button></p></form>
    <h3>학교 로고</h3><p>로그인 화면과 학생 화면 위쪽에 보여요. 정사각형에 가까운 그림이 좋아요.</p>
    <div class="logo">${s.logo ? `<img src="${esc(s.logo)}" alt="지금 로고">` : '<span>로고 없음</span>'}<label class="sm">그림 고르기<input type="file" accept="image/png,image/jpeg,image/webp" data-logo hidden></label>${s.logo ? btn('logo-clear', '로고 지우기') : ''}</div></section>
  <section><h2>학생 등록</h2><form data-form="students">${area('text', '학번 목록 (엑셀에서 학번 칸만 복사해 붙여 넣기)')}<p><button class="btn">등록</button></p></form>
    <h3>비밀번호 4자리</h3><p>리로스쿨에는 학생마다 자기 번호만 보이게 보내 주세요. 전체 목록을 공지에 올리면 다른 학생 번호로 투표할 수 있습니다.</p><p>${btn('csv', '전체 비밀번호 내려받기 (엑셀용)')}</p>
    <form data-form="cards" class="inline"><input name="prefix" inputmode="numeric" aria-label="학년과 반" placeholder="학번 앞자리 (예: 101)" required><button class="btn">카드 인쇄</button></form></section>
  <section><h2>축제가 끝난 뒤</h2><p>학번, 닉네임, 스탬프, 투표 기록, 추첨 기록을 모두 지웁니다. 되돌릴 수 없어요.</p><form data-form="wipe" class="inline"><input name="confirm" aria-label="확인 글자" placeholder="삭제 라고 입력" required><button class="btn">기록 삭제</button></form></section>
  <p>${btn('out', '로그아웃')}</p>`;
}
const load = async () => { D = await api('admin'); draw(); };
function login() { main.innerHTML = `<h1>축제 관리</h1><form data-form="login"><label for="code">관리자 코드</label><input id="code" name="code" type="password" inputmode="numeric" autocomplete="off" required><p><button class="btn wide">들어가기</button></p></form>`; }
const printView = (html) => { main.innerHTML = `<p class="noprint">${btn('print', '인쇄하기', '', 'go')} ${btn('back', '돌아가기')}</p>${html}`; scrollTo(0, 0); };
// 무대 화면에 띄워도 되도록 다른 관리 정보 없이 당첨자만 보여준다
function raffleView(id) {
  const a = D.acts.find((x) => x.id === id), list = D.winners.filter((w) => w.act === id && !w.absent), gone = D.winners.filter((w) => w.act === id && w.absent).length;
  main.innerHTML = `<p class="noprint">${btn('back', '관리 화면으로')}</p><h1 class="center">행운권 추첨</h1><p class="center">부스 스탬프를 ${esc(D.settings.goal)}개 이상 모은 학생 중에서 뽑습니다.</p>
    <div class="winners">${list.map((w) => `<div><b>${esc(w.nick ?? w.id)}</b>${w.nick ? `<span>${esc(w.id)}</span>` : '<span></span>'}${btn('absent', '자리에 없음', `data-id="${esc(w.id)}" data-act="${id}"`)}</div>`).join('')}</div>
    ${list.length < a.draws ? `<p class="center">${btn('draw', list.length || gone ? `${a.draws - list.length}명 더 뽑기` : '추첨하기', `data-act="${id}"`, 'go')}</p>` : `<p class="center">추첨이 끝났어요. ${btn('draw-clear', '이 추첨 취소', `data-act="${id}"`)}</p>`}`;
}
const fail = (e) => { say(e.message); if (e.status === 401 && D) { D = null; login(); } };

main.addEventListener('submit', async (e) => {
  e.preventDefault();
  const kind = e.target.dataset.form, f = Object.fromEntries(new FormData(e.target));
  try {
    if (kind === 'login') { const r = await api('staff/login', f); if (r.role !== 'admin') { location.href = '/staff'; return; } return await load(); }
    if (kind === 'find') { found = await api(`admin/student?id=${encodeURIComponent(f.id)}`); return draw(); }
    if (kind === 'cards') {
      const list = await api(`admin/pins?prefix=${encodeURIComponent(f.prefix)}`);
      if (!list.length) return say('그 반으로 등록된 학번이 없어요.');
      return printView(`<h2>${esc(f.prefix)} 비밀번호</h2><p>잘라서 본인에게만 나눠 주세요.</p><div class="sheetcards">${list.map((s) => `<div><b>${esc(s.id)}</b><strong>${s.pin}</strong><br>${esc(location.host)}</div>`).join('')}</div>`);
    }
    if (kind === 'students') { const r = await api('admin/students', f); await load(); return say(`학번 ${r.total}개 중 ${r.added}개를 새로 등록했어요.`); }
    if (kind === 'wipe') { await api('admin/wipe', f); found = null; await load(); return say('학생 기록을 모두 지웠어요.'); }
    if (kind === 'teacher-reissue') { await api('admin/teacher-reissue', f); await load(); return say('선생님 비밀번호를 바꿨어요.'); }
    if (kind === 'settings') f.allowPrint = !!f.allowPrint; else f.id = edit.id;
    await api(`admin/${kind}`, f); edit = null; await load(); say('저장했어요.');
  } catch (err) { fail(err); }
});
// 로고는 192px 정사각형으로 줄여서 DB에 넣는다
main.addEventListener('change', async (e) => {
  const file = e.target.matches('[data-logo]') && e.target.files[0]; if (!file) return;
  try {
    const img = new Image(), url = URL.createObjectURL(file);
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('그림을 열 수 없어요.')); img.src = url; });
    URL.revokeObjectURL(url);
    const n = 192, c = Object.assign(document.createElement('canvas'), { width: n, height: n }), k = Math.min(n / img.width, n / img.height);
    c.getContext('2d').drawImage(img, (n - img.width * k) / 2, (n - img.height * k) / 2, img.width * k, img.height * k);
    let data = c.toDataURL('image/png'); if (data.length > 90_000) data = c.toDataURL('image/webp', 0.9);
    await api('admin/settings', { logo: data }); await load(); say('로고를 저장했어요. 학생 화면에는 5분 안에 보여요.');
  } catch (err) { fail(err); }
});
main.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  const { do: act, kind, status } = b.dataset, id = b.dataset.id ?? '';
  try {
    if (act === 'edit') { edit = { kind, id: Number(id) }; draw(); $('form[data-form="' + kind + '"] input').focus(); return; }
    if (act === 'raffle') return raffleView(Number(id));
    if (act === 'draw') { const out = await api('admin/draw', { act: b.dataset.act }); D.winners = out.winners; raffleView(Number(b.dataset.act)); if (out.short) say(`추첨 대상이 모자라 ${out.short}명을 뽑지 못했어요. 기본 설정에서 필요한 스탬프 수를 줄일 수 있어요.`); return; }
    if (act === 'absent') { D.winners = (await api('admin/absent', { id })).winners; return raffleView(Number(b.dataset.act)); }
    if (act === 'draw-clear') { if (!confirm('이 추첨의 당첨자를 모두 취소할까요?')) return; D.winners = (await api('admin/draw-clear', { act: b.dataset.act })).winners; return raffleView(Number(b.dataset.act)); }
    if (act === 'csv') {
      const list = await api('admin/pins'); if (!list.length) return say('등록된 학번이 없어요.');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`\ufeff학번,비밀번호\r\n${list.map((x) => `${x.id},${x.pin}`).join('\r\n')}`], { type: 'text/csv' })); a.download = '축제_비밀번호.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); return;
    }
    if (act === 'nicks') { const list = await api('admin/nicks'); return printView(`<h2>닉네임 ${list.length}개</h2><p>문제가 있는 닉네임을 지우면 그 학생은 닉네임을 다시 정해야 합니다.</p>${list.map((x) => `<div class="item"><div><b>${esc(x.nick)}</b><small>${esc(x.id)}</small></div>${btn('nick-clear', '지우기', `data-id="${esc(x.id)}" data-list="1"`)}</div>`).join('')}`); }
    if (act === 'teacher-link') { try { await navigator.clipboard.writeText(teacherUrl()); say('선생님용 링크를 복사했어요. 선생님 단톡방에 붙여 넣으세요.'); } catch { prompt('이 링크를 복사하세요.', teacherUrl()); } return; }
    if (act === 'cancel') { edit = null; return draw(); }
    if (act === 'print') return print();
    if (act === 'back') return load();
    if (act === 'posters') return printView(`<p class="noprint">기본 설정에서 비상용 인쇄 QR을 허용해야 스탬프가 찍힙니다.</p>${D.booths.map((x) => `<div class="poster"><h2>${esc(x.name)}</h2>${qrSvg(`${location.origin}/#s=${x.id}.${x.printCode}`)}<p class="big">${x.printCode}</p></div>`).join('')}`);
    if (act === 'delete' && !confirm('삭제할까요? 이 항목에 딸린 스탬프나 투표 기록도 함께 지워집니다.')) return;
    if (act === 'reveal' && !confirm('전교생에게 결과를 공개할까요? 공개하면 되돌릴 수 없어요.')) return;
    if (act === 'out') { await api('staff/logout', {}); D = null; return login(); }
    if (act === 'delete') { await api(`admin/${kind}-delete`, { id }); edit = null; }
    if (act === 'teacher-reissue') { if (!confirm('선생님 비밀번호를 바꿀까요? 들어와 있는 선생님은 모두 다시 로그인해야 해요.')) return; await api('admin/teacher-reissue', {}); }
    if (act === 'status') await api('admin/round-status', { id, status });
    if (act === 'reveal') await api('admin/round-reveal', { id });
    if (act === 'logo-clear') { await api('admin/settings', { logo: '' }); await load(); return say('로고를 지웠어요.'); }
    if (act === 'current') await api('admin/settings', { currentAct: id });
    if (act === 'next') { const at = D.acts.findIndex((a) => a.id === Number(D.settings.currentAct)); if (at === D.acts.length - 1) return say('마지막 순서예요.'); await api('admin/settings', { currentAct: D.acts[at + 1].id }); }
    if (act === 'student-delete') { if (!confirm(`학번 ${id} 등록을 지울까요?`)) return; await api('admin/student-delete', { id }); found = null; }
    if (['reissue', 'unlock', 'nick-clear'].includes(act)) {
      await api(`admin/${act}`, { id });
      if (b.dataset.list) { b.closest('.item').remove(); return say('닉네임을 지웠어요.'); }
      found = await api(`admin/student?id=${encodeURIComponent(id)}`);
    }
    const top = $('.acts40')?.scrollTop; await load(); if (top) $('.acts40').scrollTop = top; say('반영했어요.');
  } catch (err) { fail(err); }
});
load().catch(() => login());
// 글을 쓰는 중이 아닐 때만 새로고침한다
setInterval(() => { if (D && !edit && !document.hidden && $('h1')?.textContent === '축제 관리' && !main.contains(document.activeElement) && ![...main.querySelectorAll('input,textarea')].some((x) => (x.type === 'checkbox' ? x.checked !== x.defaultChecked : x.value !== x.defaultValue))) load().catch(() => {}); }, 8000);
