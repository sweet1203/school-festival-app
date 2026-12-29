import { $, api, esc, CROWD, mask, faceNo, announce } from './common.js';

// 배치도를 받으면 여기에 층 이름과 교실이 아닌 칸(계단 등)을 넣는다. rooms: [이름, 줄, 시작 칸, 너비]
const ZONES = { g1: { name: '1학년 교실', floor: 1, rooms: [] }, g2: { name: '2학년 교실', floor: 2, rooms: [] }, etc: { name: '그 밖의 장소', floor: 2, rooms: [] } };
let S = null, me = null, pending = '', festival = '매화제', tab = 'home', filter = 'all', floor = 1, drawn = '', busy = false, timer = 0, asTeacher = location.hash === '#teacher';
const main = $('#main'), sheet = $('#sheet');
let logo = localStorage.getItem('logo') ?? ''; // 학교 로고. 다음에 열 때 바로 보이도록 휴대폰에 남겨 둔다
const picks = JSON.parse(localStorage.getItem('picks') || '{}'); // 내가 고른 가면은 이 휴대폰에만 남긴다
// 화면 제목: '매화제'는 눈 쌓인 글씨 그림으로 보여 준다. 관리자 화면에서 이름을 바꾸면 빨간 글씨로 나온다.
const slogan = (name) => `<span class="nb">${name === '매화제' ? '<img class="logo" src="/logo.webp" width="551" height="207" alt="매화제">' : `<span class="fest">${esc(name)}</span>`}로</span> <span class="nb">행복한 하루</span>`;
const boothName = (b) => esc(b.name).replace('♥', '♥<wbr>');
const has = (id) => me?.stamps.includes(id);
// 동그라미 안에 부스 이름 전체를 넣는다. 짧은 낱말은 한 줄로 묶고, 가장 긴 줄에 맞춰 글자 크기를 정한다.
const label = (name) => {
  const lines = [];
  for (const word of name.replace(/([♥♡★☆])(?=.)/gu, '$1 ').split(/\s+/).filter(Boolean)) {
    const chars = [...word], half = Math.ceil(chars.length / 2);
    for (const part of chars.length > 7 ? [chars.slice(0, half).join(''), chars.slice(half).join('')] : [word]) {
      const last = lines.at(-1);
      if (last && [...last].length + 1 + [...part].length <= 5) lines[lines.length - 1] = `${last} ${part}`; else lines.push(part);
    }
  }
  const size = Math.min(20, 78 / Math.max(...lines.map((l) => [...l].length)), 62 / lines.length);
  return `<span class="label" style="font-size:${size.toFixed(1)}cqw">${lines.map(esc).join('<br>')}</span>`;
};
const seal = (b, i = b.id, extra = '') => `<span class="seal ${extra}" style="--r:${[-9, 6, -4, 11, -13, 3][i % 6]}deg"><b>${extra === 'tiny' ? esc(b.short) : label(b.name)}</b></span>`;

/* ── 화면 ── */
const gate = () => (asTeacher ? teacherGate() : studentGate());
const teacherGate = () => `<section class="panel gate">${logo ? `<img class="mark" src="${esc(logo)}" alt="학교 로고">` : ''}<h1><span>${slogan(festival)}</span></h1><p>선생님 화면입니다. 부스 현황과 공연 순서를 보고 복면가왕에 투표하세요.</p>
  <form id="teacher-login" class="card"><label for="tid">선생님 공통 아이디</label><input id="tid" name="id" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="20" required>
    <label for="tpin">비밀번호</label><input id="tpin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="8" required><small>여러 선생님이 같은 아이디로 동시에 들어올 수 있어요.</small>
    <p class="error" role="alert"></p><button class="btn wide">들어가기</button></form></section>`;
const studentGate = () => `<section class="panel gate">${logo ? `<img class="mark" src="${esc(logo)}" alt="학교 로고">` : ''}<h1><span>${slogan(festival)}</span></h1><p>로그인하고 매화제를 더 알차게 즐기세요!!</p>
  <form id="login" class="card"><label for="sid">학번</label><input id="sid" name="id" inputmode="numeric" autocomplete="username" maxlength="8" required>
    <label for="snick">닉네임</label><input id="snick" name="nick" autocomplete="off" maxlength="8" placeholder="2~8자"><small>처음 한 번만 정해요. 다시 로그인할 때는 비워도 됩니다. 욕설은 쓸 수 없어요.</small>
    <label for="spin">비밀번호 4자리</label><input id="spin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="4" required><small>리로스쿨에서 받은 번호를 입력하세요.</small>
    <p class="error" role="alert"></p><button class="btn wide">들어가기</button></form></section>`;
const renick = () => `<section class="panel gate"><h1>닉네임을 다시 정해 주세요</h1><p>전에 쓰던 닉네임은 사용할 수 없게 되었어요. 스탬프와 투표 기록은 그대로 있습니다.</p>${nickForm()}</section>`;
const nickForm = () => `<form id="nick" class="card"><label for="nnick">닉네임</label><input id="nnick" name="nick" autocomplete="off" maxlength="8" placeholder="2~8자" required><p class="error" role="alert"></p><button class="btn wide">저장</button></form>`;

// 축제 일정. 시간은 한국 시간이고, '지금' 표시는 축제 날에만 나온다. 축제가 지나면 카드를 숨긴다.
const DAY = '2026-12-29';
const SCHEDULE = [
  ['08:40', '12:00', '부스 체험', '부스 탭을 참고해요!<br>카페, 소원 팔찌, 트리 포토부스는 10시에 다시 시작!'],
  ['12:00', '13:00', '점심시간', '밥 먹고 13시까지 강당으로!!'],
  ['13:00', '', '축제 공연', '나를 뽐낼 시간!'],
];
const TIMES = [['08:40', '09:50'], ['09:50', '11:00'], ['11:00', '12:00']]; // 부스 1·2·3타임. 3타임만 60분
const clock = () => { const t = new Date(Date.now() + 9 * 3_600_000).toISOString(); return [t.slice(0, 10), t.slice(11, 16)]; };
const LUNCH = ['참치마요덮밥', '김치콩나물국', '뉴진면분모자떡볶이', '도토리묵야채무침', '겉바속쫄핫도그/케찹', '배추김치', '카프리썬']; // 축제날 급식
const lunchSheet = () => openSheet(`<h2 id="sheet-title">축제날 급식</h2><p>12월 29일 화요일, 12:00 ~ 13:00</p><ul class="menu">${LUNCH.map((x) => `<li><b>${x}</b></li>`).join('')}</ul>`);
function timesSheet() {
  const [day, hm] = clock();
  openSheet(`<h2 id="sheet-title">부스 타임 시간표</h2><div class="sched"><p>1·2타임은 70분, 3타임은 60분이에요.</p><ol>${TIMES.map(([from, to], i) => { const on = day === DAY && hm >= from && hm < to; return `<li${on ? ' aria-current="time"' : ''}><b>${i + 1}타임</b><span class="when">${from} ~ ${to}</span>${on ? '<em>지금</em>' : ''}</li>`; }).join('')}</ol></div>`);
}
function schedule() {
  const [day, hm] = clock();
  if (day > DAY) return '';
  const at = day === DAY ? SCHEDULE.findIndex(([from, to]) => hm >= from && (!to || hm < to)) : -1;
  if (at === SCHEDULE.length - 1) return '<section class="panel sched"><a class="row on" href="#stage"><span><b>축제 공연</b>나를 뽐낼 시간!</span><em>지금</em></a></section>';
  return `<section class="panel sched"><h2>${day === DAY ? '오늘 일정' : '축제 일정'}</h2>${S.date ? `<p>${esc(S.date)}</p>` : ''}
    ${at === 1 ? '<p class="call">13시까지 강당으로!!</p>' : ''}
    <ol>${SCHEDULE.map(([from, to, name, note], i) => `<li${i === at ? ' aria-current="time"' : ''}><span class="when">${from}<br>${to ? `~ ${to}` : '부터'}</span><span><b>${name}</b>${note}${['<button type="button" data-open="times">타임 시간표 보기</button>', '<button type="button" data-open="lunch">급식 보기</button>'][i] ?? ''}</span>${i === at ? '<em>지금</em>' : ''}</li>`).join('')}</ol></section>`;
}

// 홈 맨 위의 큰 홍보. 부스 체험이 끝나면(12시) 저절로 사라진다
function promo() {
  const [day, hm] = clock();
  if (day > DAY || (day === DAY && hm >= SCHEDULE[0][1])) return '';
  const ad = (key, art, name, line, place) => `<button type="button" class="ad ${key}" data-open="${key}"><span class="shot">${art}</span><span class="say"><strong>${name}</strong><span>${line}</span><em>${place}</em></span></button>`;
  return `<section class="panel promo"><h2>사진 찍고, 소원 빌고!</h2>
    ${ad('photo', photoScene, '트리 포토부스', '큰 트리 앞에서 인생샷 남겨요!', '1층 2030그린나래 교실')}
    ${ad('band', '<img class="band" src="/photo/band.svg" alt="">', '소원 실팔찌 만들기', '팔찌가 끊어지면 소원이 이루어진대요!', '1층 2030그린나래 교실 옆 공간')}</section>`;
}

const KIND = { act: '공연 중', vote: '진행 중' };
function home() {
  const n = me.stamps.length, at = S.acts.findIndex((a) => a.id === S.currentAct), act = S.paused ? null : S.acts[at], next = S.acts[at + 1], open = S.rounds.find((x) => x.status === 'open');
  const done = open && me.voted.includes(open.id);
  const people = S.booths.reduce((sum, b) => sum + b.count, 0), calm = CROWD.map((_, i) => S.booths.filter((b) => b.crowd === i).length);
  return `${promo()}${schedule()}${me.teacher ? `<section class="panel"><h1>지금 부스 현황</h1>
    <a class="card now" href="#booth"><span class="count"><b>${people}</b>명 누적 참여 <span>부스 ${S.booths.length}곳</span></span><span class="calm">${CROWD.map((t, i) => `<em class="crowd c${i}">${t} ${calm[i]}곳</em>`).join('')}</span></a></section>` : `<section class="panel">
    <h1>${toRaffle(n)}</h1>
    <div class="card"><div class="slots">${S.booths.map((b, i) => `<button type="button" data-booth="${b.id}" class="slot" aria-label="${esc(b.name)}, ${has(b.id) ? '참여함' : '아직 안 함'}">${has(b.id) ? seal(b, i) : `<i>${label(b.name)}</i>`}</button>`).join('')}</div>
    <p class="count"><b>${n}</b> / ${S.booths.length}개</p></div>
  </section>`}
  <section>
    ${S.notice ? `<p class="panel"><b>알림</b> ${esc(S.notice)}</p>` : ''}
    ${open ? `<a class="row hot" href="#vote"><span><b>${esc(open.title)} 투표 중</b>${done ? '투표를 마쳤어요' : '마감 전에 한 표를 주세요'}</span><em>${done ? '완료' : '투표하기'}</em></a>` : ''}
    <div class="panel"><h2>무대</h2>
    ${act ? `<a class="row on" href="#stage"><span><b>${esc(act.title)}</b>${esc(act.team)}</span><em>${KIND[act.kind]}</em></a>` : ''}
    ${next ? `<a class="row quiet" href="#stage"><span><b>${esc(next.title)}</b>${esc(next.team)}</span><em>다음 순서</em></a>` : act ? '' : '<p class="empty">아직 등록된 공연이 없어요.</p>'}
    ${S.sample ? '<p class="fine">참여 인원, 혼잡도, 복면가왕 참가자는 화면을 보기 위한 예시예요.</p>' : ''}
  </div></section>`;
}

// 스탬프 없이 안내만 하는 곳. 관리자 화면이 아니라 여기에서 고친다.
const MENU = [
  ['음료', [['아이스티', '500원', '망고 추가 시 총 1,000원'], ['딸기라떼', '600원'], ['초코라떼', '600원', 'HOT / ICE'], ['레몬에이드', '500원']]],
  ['겨울 간식', [['미니 붕어빵', '1개 300원', '3개 700원'], ['호빵', '900원'], ['어묵', '300원']]],
];
const LABS = [['과학1실', '물리실', ['AR 사격', '모션스포츠']], ['과학2실', '화학실', ['직업<wbr>전문학교 부스']], ['과학3실', '생명과학실', ['직업<wbr>전문학교 부스']]];
const STAR = '<svg viewBox="-12 -12 24 24"><path d="M0-10Q1.600-1.600 10 0 1.600 1.600 0 10-1.600 1.600-10 0-1.600-1.600 0-10z" fill="#ffd84a" stroke="#14264f" stroke-width="1.500" stroke-linejoin="round"/></svg>';
const photoScene = `<span class="scene" aria-hidden="true"><img class="tree" src="/photo/tree.webp" alt=""><img class="snap a" src="/photo/cam1.webp" alt=""><img class="snap b" src="/photo/cam2.webp" alt="">${[[17.4, 29.6, 2.7, 0], [33.9, 14.6, 2.1, -0.7], [52.5, 26.2, 2.4, -1.3], [64, 46.8, 2, -0.4]].map(([x, y, w, d]) => `<i style="left:${x}%;top:${y}%;width:${w}%;animation-delay:${d}s">${STAR}</i>`).join('')}</span>`;
const OPEN = '<span class="from">10시에 다시 시작</span>'; // 카페, 포토부스(트리), 소원 팔찌 안내
const PLACES = {
  1: () => `<h2 class="zone">2030그린나래 교실</h2><div class="plan"><button type="button" class="spot photo" data-open="photo">${photoScene}<span class="name"><small>2030그린나래</small><b>포토부스</b>${OPEN}</span></button></div>
    <h2 class="zone">2030그린나래 교실 옆 공간</h2><div class="plan"><button type="button" class="spot photo" data-open="band"><span class="scene" aria-hidden="true"><img class="band" src="/photo/band.svg" alt=""></span><span class="name"><b>소원 팔찌<br>만들기</b>${OPEN}</span></button></div>`,
  2: () => `<h2 class="zone">무한상상실</h2><div class="plan"><button type="button" class="spot" data-open="menu"><b>학생회 카페</b>${OPEN}<span class="more">메뉴 보기</span></button></div>
    <h2 class="zone">과학실</h2><div class="plan">${LABS.map(([room, sub, what]) => `<div class="spot lab"><small>${room}<br>(${sub})</small><b>${what.join('<br>')}</b></div>`).join('')}</div>`,
};
const menuSheet = () => openSheet(`<div class="cafe"><h2 id="sheet-title"><img src="/photo/menu.webp" width="1000" height="540" alt="학생회 카페 메뉴"></h2><p>학생회 카페 <span>2층 무한상상실</span></p>${OPEN}${MENU.map(([group, items]) => `<h3>${group}</h3><ul class="menu">${items.map(([name, price, more]) => `<li><b>${name}</b><span>${price}${more ? `<small>${more}</small>` : ''}</span></li>`).join('')}</ul>`).join('')}</div>`);
const photoSheet = () => openSheet(`<h2 id="sheet-title">포토부스</h2><p>1층 2030그린나래 교실</p>${OPEN}<div class="shot">${photoScene}</div><p>큰 트리와 선물상자 앞에서 사진을 찍어요!</p>`);
const bandSheet = () => openSheet(`<h2 id="sheet-title">소원 팔찌 만들기</h2><p>1층 2030그린나래 교실 옆 공간</p>${OPEN}<div class="shot"><img class="band" src="/photo/band.svg" alt="실을 꼬아 만든 소원 팔찌 세 개"></div><p>소원을 빌면서 팔찌를 묶어요. 팔찌가 저절로 끊어지면 소원이 이루어진대요!</p>`);
// 행운권 추첨까지 남은 스탬프. 기준 개수는 관리자 화면의 기본 설정에서 정한다
const toRaffle = (n) => (S.goal > n ? `행운권 추첨까지 ${S.goal - n}개 남았어요` : '행운권 추첨 대상이에요');
const cell = (cls, row, col, span) => `class="${cls}" style="grid-row:${row};grid-column:${col}/span ${span}"`;
function booth() {
  const show = (b) => filter === 'all' || (filter === 'done') === !!has(b.id);
  const here = S.booths.filter((b) => (ZONES[b.zone]?.floor ?? 2) === floor);
  const t = me.teacher, list = t ? [...S.booths].sort((a, b) => b.count - a.count || a.id - b.id) : here.filter(show), done = here.filter((b) => has(b.id)).length;
  return `<section class="panel">
    <h1>${t ? '부스 현황' : '부스 지도'}</h1>
    <div class="seg floors" role="group" aria-label="층 고르기">${[1, 2].map((n) => `<button type="button" data-floor="${n}" aria-pressed="${floor === n}">${n}층</button>`).join('')}</div>
    ${t ? '' : `<div class="seg" role="group" aria-label="부스 골라 보기">${[['all', `전체 ${here.length}`], ['todo', `미참여 ${here.length - done}`], ['done', `참여 ${done}`]].map(([k, t]) => `<button type="button" data-filter="${k}" aria-pressed="${filter === k}">${t}</button>`).join('')}</div>`}
    ${Object.entries(ZONES).map(([key, z]) => [key, z, here.filter((b) => b.zone === key)]).filter(([, , bs]) => bs.length).map(([, z, bs]) => `<h2 class="zone">${z.name}</h2><div class="plan">
      ${z.rooms.map(([t, r, c, s]) => `<div ${cell('room', r, c, s)}>${t}</div>`).join('')}
      ${bs.map((b) => `<button type="button" data-booth="${b.id}" ${cell(`stall c${b.crowd}${show(b) ? '' : ' off'}${has(b.id) ? ' got' : ''}`, b.row, b.col, b.span)}><small>${esc(b.place.replace(' 교실', ''))}</small><b>${boothName(b)}</b><small>${b.count}명 <span class="crowd">${CROWD[b.crowd]}</span></small></button>`).join('')}
    </div>`).join('')}
    ${PLACES[floor]()}
    <p class="fine">${t ? '' : '빨간 테두리는 내가 다녀온 부스예요. '}인원은 지금까지 참여한 누적 수이고, 혼잡도는 부스 담당자가 알려줍니다.</p></section>
    <section class="panel"><h2>${t ? '참여 많은 순서' : `${floor}층 ${{ all: '모든 부스', todo: '아직 안 간 부스', done: '다녀온 부스' }[filter]}`}</h2>
    ${list.length ? list.map((b) => `<button type="button" class="row quiet" data-booth="${b.id}"><span><b>${esc(b.name)}</b>${esc(b.place)}${t ? `, ${b.count}명` : ''}</span>${has(b.id) ? seal(b, b.id, 'tiny') : `<em class="crowd c${b.crowd}">${CROWD[b.crowd]}</em>`}</button>`).join('')
      : `<p class="empty">${filter === 'done' ? '이 층에서 받은 스탬프가 아직 없어요. 부스에 참여하고 스탬프를 받아보세요.' : '이 층의 부스를 모두 다녀왔어요.'}</p>`}
  </section>`;
}

function stage() {
  const at = S.acts.findIndex((a) => a.id === S.currentAct), on = S.paused ? -1 : at;
  const item = (a, i) => `<li class="${i === on ? 'now' : i <= at ? 'past' : ''} ${a.kind}"><span class="num">${esc(a.start || a.num)}</span><div><b>${esc(a.title)}</b>${i === on ? `<em>${KIND[a.kind]}</em>` : ''}${a.team ? `<span>${esc(a.team)}</span>` : ''}${a.about ? `<p>${esc(a.about)}</p>` : ''}</div></li>`;
  const parts = [...new Set(S.acts.map((a) => a.part))];
  return `<section class="panel"><h1>공연 순서</h1>${S.acts.length ? '' : '<p class="empty">아직 등록된 공연이 없어요.</p>'}</section>
    ${parts.map((p) => `<section class="panel">${p ? `<h2>${esc(p)}</h2>` : ''}<ol class="acts">${S.acts.map((a, i) => (a.part === p ? item(a, i) : '')).join('')}</ol></section>`).join('')}`;
}

function vote() {
  const offset = faceNo(S.rounds);
  const order = { open: 0, closed: 2, ready: 3 }, place = (r) => (r.id === S.stage && r.status === 'ready' ? 1 : order[r.status]); // 무대에서 노래하는 대결을 위로
  return `<section class="panel"><h1>복면가왕</h1><p>${me.teacher ? '이 휴대폰으로 라운드마다 한 표씩. 투표하면 바꿀 수 없어요.' : '한 사람이 한 표씩. 투표하면 바꿀 수 없어요.'}</p></section>
  ${[...S.rounds].sort((a, b) => place(a) - place(b) || a.id - b.id).map((r) => {
    const voted = me?.voted.includes(r.id), total = r.candidates.reduce((n, c) => n + (c.votes ?? 0), 0), top = Math.max(...r.candidates.map((c) => c.votes ?? 0), 0);
    const tie = r.candidates.filter((c) => c.votes === top).length > 1;
    const status = r.revealed ? `${total}명 투표` : r.status === 'open' ? (voted ? '투표 완료' : '투표 중') : r.status === 'closed' ? '마감, 결과 집계 중' : r.id === S.stage && r.candidates.length ? '지금 무대' : '시작 전';
    return `<article class="round ${r.status}${r.revealed ? ' shown' : ''}"><header><h2>${esc(r.title)}</h2><em>${status}</em></header>
      ${r.candidates.length ? `<div class="duel">${r.candidates.map((c, i) => `<div class="singer${r.revealed && total && c.votes === top ? ' win' : ''}">${mask(offset.get(r.id) + i)}<b>${esc(c.name)}</b><p>${esc(c.note)}</p>
        ${r.revealed ? `<div class="bar"><i style="width:${total ? c.votes / total * 100 : 0}%"></i></div><strong>${c.votes}표${total && c.votes === top ? (tie ? ', 동점' : ', 승리') : ''}</strong>`
        : r.status === 'open' ? (voted ? (picks[`${me.id}:${r.id}`] === c.id ? '<strong class="mine">내가 고른 가면</strong>' : '') : `<button type="button" class="btn" data-vote="${r.id}:${c.id}">투표</button>`) : ''}</div>`).join('')}</div>` : '<p class="empty">참가자는 무대가 시작되면 알려드려요.</p>'}</article>`;
  }).join('') || '<p class="panel">복면가왕이 시작되면 대진표가 여기에 나와요.</p>'}`;
}

function draw() {
  const inside = S && me?.nick, html = me && !me.nick ? renick() : inside ? { home, booth, stage, vote }[tab]() : gate();
  document.body.classList.toggle('out', !inside); document.body.classList.toggle('home', !!inside && tab === 'home'); document.body.classList.toggle('teacher', !!me?.teacher);
  document.title = S?.title ?? festival; if ($('#title').dataset.name !== document.title) { $('#title').innerHTML = slogan(document.title); $('#title').dataset.name = document.title; }
  $('#who').textContent = me?.nick ?? '';
  for (const a of document.querySelectorAll('.tabs a')) a.toggleAttribute('aria-current', a.dataset.tab === tab);
  if (html === drawn) return;
  const key = document.activeElement?.closest?.('main [data-booth], main [data-floor], main [data-filter], main [data-vote]')?.dataset;
  drawn = main.innerHTML = html;
  if (key) { const [k, v] = Object.entries(key)[0]; main.querySelector(`[data-${k}="${CSS.escape(v)}"]`)?.focus({ preventScroll: true }); }
}
function signedOut() { if (me?.teacher) { asTeacher = true; history.replaceState(null, '', '#teacher'); } me = null; S = null; clearTimeout(timer); if (sheet.open) sheet.close(); draw(); }

/* ── 시트 ── */
let stopCam = () => {};
function openSheet(html) { stopCam(); sheet.innerHTML = `<button type="button" class="close" data-close aria-label="닫기">닫기</button>${html}`; if (!sheet.open) sheet.showModal(); }
sheet.addEventListener('close', () => stopCam());
sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });
const errorIn = (msg) => { const p = $('.error', sheet); if (p) p.textContent = msg; };

function boothSheet(id) {
  const b = S.booths.find((x) => x.id === id); if (!b) return;
  openSheet(`<h2 id="sheet-title">${esc(b.name)}</h2>${b.about ? `<p>${esc(b.about)}</p>` : ''}
    <dl><dt>위치</dt><dd>${esc(b.place)}</dd><dt>운영</dt><dd>${esc(b.club)}</dd><dt>누적 참여</dt><dd>${b.count}명</dd><dt>지금</dt><dd><span class="crowd c${b.crowd}">${CROWD[b.crowd]}</span></dd></dl>
    ${has(b.id) ? `<div class="donebox">${seal(b, b.id)}<b>참여한 부스예요</b></div>` : me.teacher ? '' : '<button type="button" class="btn wide" data-open="scan">스탬프 받기</button>'}`);
}

// 앱을 보고 있는 동안 복면가왕 결과가 공개되면 한 번 띄운다. 스탬프를 찍는 중이면 방해하지 않는다
function winSheet(r) {
  const a = announce(r.candidates); if (!a.winners.length || (sheet.open && $('form, video, [data-cast]', sheet))) return; // 코드 입력이나 투표 중에는 끼어들지 않는다
  const at = faceNo(S.rounds).get(r.id), mine = picks[`${me.id}:${r.id}`], won = r.candidates.filter((c) => a.winners.includes(c.id));
  const bits = Array.from({ length: 18 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--d:${(i % 6) * 0.12}s;--c:var(--${['seal', 'field', 'c0'][i % 3]})"></i>`).join('');
  openSheet(`<div class="reveal"><p class="drum" aria-hidden="true">${r.candidates.slice(0, 4).map((c) => mask(at + r.candidates.indexOf(c))).join('')}</p>
    <div class="crowned"><div class="bits" aria-hidden="true">${bits}</div>${won.map((c) => mask(at + r.candidates.indexOf(c))).join('')}
    <h2 id="sheet-title">${won.map((c) => esc(c.name)).join(', ')} ${won.length > 1 ? '공동 우승!' : '승리!'}</h2><p>${esc(r.title)}, ${won[0].votes}표</p>${a.winners.includes(mine) ? '<b class="hit">내가 고른 가면이에요. 적중!</b>' : ''}</div></div>`);
}

async function scanSheet() {
  openSheet(`<h2 id="sheet-title">스탬프 받기</h2><div class="cam"><video playsinline muted></video><p>카메라를 준비하고 있어요.</p></div>
    <form id="code"><label for="bcode">QR이 안 되면 코드 입력</label><div class="inline"><input id="bcode" name="code" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="부스 화면의 숫자 6자리" required><button class="btn">확인</button></div><p class="error" role="alert"></p></form>`);
  const box = $('.cam', sheet), video = $('video', box), note = $('p', box);
  let live = true, stream;
  stopCam = () => { live = false; stream?.getTracks().forEach((t) => t.stop()); stopCam = () => {}; };
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('none');
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (!live) return stream.getTracks().forEach((t) => t.stop());
    video.srcObject = stream; await video.play(); note.textContent = '부스 화면의 QR을 비춰 주세요';
  } catch {
    if (live) { box.classList.add('none'); note.textContent = '카메라를 쓸 수 없어요. 아래에 코드를 입력하거나, 휴대폰 기본 카메라로 QR을 찍어도 됩니다.'; }
    return;
  }
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  let last = '';
  const look = async () => {
    if (!live) return;
    if (video.videoWidth && window.jsQR) {
      const k = Math.min(1, 480 / video.videoWidth); cv.width = video.videoWidth * k; cv.height = video.videoHeight * k;
      cx.drawImage(video, 0, 0, cv.width, cv.height);
      const hit = window.jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' })?.data;
      if (hit && hit !== last) {
        last = hit;
        const m = hit.match(/#s=(\d+\.\d+)$/);
        if (m) await stamp(m[1]); else errorIn('축제 부스의 QR이 아니에요.');
      }
    }
    setTimeout(look, 160);
  };
  look();
}

async function stamp(code) {
  if (me?.teacher) return openSheet('<h2 id="sheet-title">선생님 화면에서는 스탬프를 받지 않아요</h2><p>부스 QR은 학생만 찍을 수 있어요.</p><button type="button" class="btn wide" data-close>확인</button>');
  if (busy) return; busy = true;
  try {
    const out = await api('stamp', { code });
    const b = S.booths.find((x) => x.id === out.booth) ?? { id: out.booth, short: '참여', name: '부스' };
    me = out.me;
    if (out.added) b.count = (b.count ?? 0) + 1;
    draw();
    openSheet(`<div class="stamped">${seal(b, b.id, `big${out.added ? ' press' : ''}`)}<h2 id="sheet-title">${esc(b.name)}</h2><p>${out.added ? `스탬프 ${me.stamps.length}개. ${toRaffle(me.stamps.length)}.` : '이미 스탬프를 받은 부스예요.'}</p><button type="button" class="btn wide" data-close>확인</button></div>`);
  } catch (e) {
    if (e.status === 401) { pending = code; signedOut(); } else if ($('.error', sheet) && sheet.open) errorIn(e.message);
    else openSheet(`<h2 id="sheet-title">스탬프를 받지 못했어요</h2><p>${esc(e.message)}</p><button type="button" class="btn wide" data-open="scan">다시 하기</button>`);
  } finally { busy = false; }
}

function voteSheet(round, cand) {
  const r = S.rounds.find((x) => x.id === round), i = r?.candidates.findIndex((x) => x.id === cand), c = r?.candidates[i];
  if (!c || me.voted.includes(round)) return sheet.close();
  openSheet(`<div class="stamped">${mask(S.rounds.slice(0, S.rounds.indexOf(r)).reduce((n, x) => n + x.candidates.length, 0) + i)}<h2 id="sheet-title">${esc(c.name)}에게 투표할까요?</h2><p>${me.teacher ? `${esc(r.title)} 한 표예요. 이 휴대폰으로는 한 번만 투표할 수 있고, 바꿀 수 없어요.` : `학번 ${esc(me.id)}의 ${esc(r.title)} 한 표예요. 투표하면 바꿀 수 없어요.`}</p><p class="error" role="alert"></p><button type="button" class="btn wide" data-cast="${round}:${cand}">투표하기</button></div>`);
}
async function cast(btn, round, candidate) {
  btn.disabled = true;
  try {
    me = await api('vote', { round, candidate });
    picks[`${me.id}:${round}`] = candidate; localStorage.setItem('picks', JSON.stringify(picks));
    draw(); openSheet('<h2 id="sheet-title">투표했어요</h2><p>결과는 마감한 뒤 이 화면에서 공개됩니다.</p><button type="button" class="btn wide" data-close>확인</button>');
  } catch (e) {
    btn.disabled = false; errorIn(e.message);
    if (e.status === 401) signedOut(); else if (e.status === 409) { btn.hidden = true; load(); }
  }
}

/* ── 입력 ── */
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-booth],[data-floor],[data-filter],[data-vote],[data-cast],[data-open],#scan,#who'); if (!t) return;
  const d = t.dataset;
  if (t.id === 'scan' || d.open === 'scan') scanSheet();
  else if (d.open === 'times') timesSheet();
  else if (d.open === 'lunch') lunchSheet();
  else if (d.open === 'menu') menuSheet();
  else if (d.open === 'photo') photoSheet();
  else if (d.open === 'band') bandSheet();
  else if (t.id === 'who') openSheet(me.teacher ? '<h2 id="sheet-title">선생님</h2><p>공통 아이디로 들어왔어요. 투표는 휴대폰마다 라운드별로 한 번 할 수 있습니다.</p><button type="button" class="btn wide line" id="logout">로그아웃</button>' : `<h2 id="sheet-title">${esc(me.nick)}</h2><p>학번 ${esc(me.id)}, 스탬프 ${me.stamps.length}개</p><h3>닉네임 바꾸기</h3>${nickForm()}<button type="button" class="btn wide line" id="logout">로그아웃</button>`);
  else if (d.booth) boothSheet(Number(d.booth));
  else if (d.floor) { floor = Number(d.floor); draw(); }
  else if (d.filter) { filter = d.filter; draw(); }
  else if (d.vote) voteSheet(...d.vote.split(':').map(Number));
  else if (d.cast) cast(t, ...d.cast.split(':').map(Number));
});
sheet.addEventListener('click', async (e) => { if (e.target.id === 'logout') { await api('logout', {}).catch(() => {}); signedOut(); } });
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  // 폼 안에 name="id" 입력칸이 있으면 form.id 가 그 칸을 가리키므로 속성으로 읽는다
  const form = e.target, f = Object.fromEntries(new FormData(form)), kind = form.getAttribute('id'), error = $('.error', form);
  error.textContent = '';
  if (kind === 'code') return stamp(f.code);
  const btn = $('.btn', form); btn.disabled = true;
  try {
    me = await api(kind, f);
    if (sheet.open) sheet.close();
    await load(); scrollTo(0, 0);
    if (pending) { const code = pending; pending = ''; stamp(code); }
  } catch (err) { if (kind === 'nick' && err.status === 401) return signedOut(); error.textContent = err.message; btn.disabled = false; }
});

/* ── 주소와 새로고침 ── */
// 선생님용 바로 들어가는 링크(#teacher=비밀번호). 비밀번호는 읽자마자 주소창에서 지운다. # 뒤는 서버로 보내지지 않아 접속 기록에도 남지 않는다
async function teacherLink() {
  const bad = { '#teacher-old': '이 링크의 비밀번호가 맞지 않아요. 관리자 화면에서 링크를 다시 복사해 주세요.', '#teacher-wait': '여러 번 틀려서 잠시 막혔어요. 2분 뒤에 다시 눌러 주세요.' }[location.hash];
  if (bad) { asTeacher = true; history.replaceState(null, '', '#teacher'); signedOut(); $('.gate .error').textContent = bad; return true; }
  const m = location.hash.match(/^#teacher=(\d{6,8})$/);
  if (!m) return false;
  asTeacher = true; history.replaceState(null, '', '#teacher');
  try { await api('teacher-login', { id: 'teacher', pin: m[1] }); await load(); }
  catch (e) { signedOut(); $('.gate .error').textContent = e.status === 401 ? '이 링크의 비밀번호가 맞지 않아요. 관리자 화면에서 링크를 다시 복사해 주세요.' : e.message; }
  return true;
}
function route() {
  if (/^#teacher[=-]/.test(location.hash)) return teacherLink();
  const h = location.hash, m = h.match(/^#s=(\d+\.\d+)$/); // 기본 카메라로 QR을 찍고 들어온 경우
  if (m) { history.replaceState(null, '', '#home'); tab = 'home'; draw(); if (me?.nick) stamp(m[1]); else pending = m[1]; return; }
  if (h === '#teacher') asTeacher = true; // 선생님 화면은 따로 알려 준 이 주소로만 들어온다. 새로고침해도 남도록 주소를 그대로 둔다
  const next = ['home', 'booth', 'stage', 'vote'].includes(h.slice(1)) ? h.slice(1) : 'home';
  if (next !== tab) { tab = next; scrollTo(0, 0); }
  draw(); if (S) load();
}
async function load() {
  clearTimeout(timer);
  try {
    const before = S; S = await api('state'); me = S.me; $('#offline').hidden = true; draw();
    const fresh = before && me.nick && S.rounds.find((r) => r.revealed && before.rounds.some((b) => b.id === r.id && !b.revealed)); if (fresh) winSheet(fresh);
  } catch (e) {
    if (e.status === 401) { festival = (await api('hello').catch(() => null))?.title ?? festival; return signedOut(); }
    if (S) $('#offline').hidden = false; else main.innerHTML = drawn = '<p class="loading">축제 정보를 불러오지 못했어요. 잠시 뒤 자동으로 다시 시도합니다.</p>';
  }
  // 500명이 같은 순간에 몰리지 않도록 간격을 조금씩 다르게 한다. 무료 사용량(월 100만 요청)을 아끼려고 탭을 옮기거나 앱으로 돌아올 때만 바로 새로 받는다.
  if (!document.hidden) timer = setTimeout(load, (tab === 'vote' ? 15_000 : 30_000) * (0.85 + Math.random() * 0.3));
}
document.addEventListener('visibilitychange', () => (document.hidden ? clearTimeout(timer) : me && load()));
addEventListener('hashchange', route);
function showLogo() {
  $('#mark').hidden = !logo; if (logo) $('#mark').src = logo;
  const g = $('.gate'), img = g?.querySelector('.mark');
  if (g && logo && !img) g.insertAdjacentHTML('afterbegin', `<img class="mark" src="${esc(logo)}" alt="학교 로고">`); else if (img) { if (logo) img.src = logo; else img.remove(); }
}
showLogo();
fetch('/api/logo').then((r) => r.json()).then((d) => {
  if (typeof d.logo !== 'string' || d.logo === logo) return;
  logo = d.logo; if (logo) localStorage.setItem('logo', logo); else localStorage.removeItem('logo'); showLogo();
}).catch(() => {});
if (!await teacherLink()) await load();
route();
