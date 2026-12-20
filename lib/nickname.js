// 닉네임 규칙: 한글 완성형·영문·숫자 2~8자. 자음만 쓴 욕(초성)과 특수문자 우회는 글자 규칙에서 이미 걸러진다.
const BAD = `시발 씨발 씨빨 시빨 쉬발 슈발 씨팔 시팔 쓰발 씨벌 시벌 썅 쌍년 쌍놈 씹 좆 좇 존나 졸라 조까 족까 병신 븅신 빙신 등신 지랄 염병 개새 새끼 쌔끼 새키 색기 색히 개년 개놈 미친 미췬 또라이 돌아이
느금 니애미 니엄마 니미 애미 애비 엠창 창녀 창놈 걸레 화냥 보지 자지 잠지 섹스 쎅스 섹시 야동 야스 자위 딸딸 강간 성기 불알 변태 몰카 꼴려 발정 오르가 콘돔 매춘 룸살롱
장애인 정신병 찐따 한남 한녀 김치녀 된장녀 맘충 급식충 틀딱 홍어 일베 메갈 짱깨 쪽바리 깜둥이 호모 자살 살인 뒤져 뒈져 닥쳐 꺼져 엿먹 마약 대마초 필로폰
fuck fuk fck shit bitch dick cock pussy penis vagina sex porn nigg asshole bastard slut whore cunt sibal ssibal tlqkf qudtls whssk wlfkf alcls gaesaeki byungsin jonna jiral`.split(/\s+/);
const RESERVED = ['관리자', '운영자', '운영진', '학생회', '선생님', '교장', '교감', 'admin', 'staff'];

export const nickKey = (nick) => nick.normalize('NFKC').toLowerCase();
const leet = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };

/** 문제가 있으면 학생에게 보여줄 문장을, 괜찮으면 빈 글자를 돌려준다. */
export function nickProblem(nick, extra = []) {
  if (!/^[가-힣a-zA-Z0-9]{2,8}$/.test(nick)) return '닉네임은 한글, 영문, 숫자로 2~8자까지 쓸 수 있어요. 띄어쓰기와 기호는 안 돼요.';
  if (!/[가-힣a-zA-Z]/.test(nick)) return '숫자로만 된 닉네임은 쓸 수 없어요.';
  const key = nickKey(nick);
  // 시1발, f4ck 처럼 숫자를 끼우거나 바꿔 쓴 경우까지 본다
  const forms = [key, key.replace(/[0-9]/g, ''), key.replace(/[a-z0-9]/g, ''), key.replace(/[0134579]/g, (d) => leet[d] ?? d)];
  const hit = (words) => words.some((w) => forms.some((f) => f.includes(w)));
  if (hit(RESERVED)) return '운영진으로 오해할 수 있는 닉네임은 쓸 수 없어요.';
  if (hit([...BAD, ...extra])) return '쓸 수 없는 말이 들어 있어요. 다른 닉네임을 정해 주세요.';
  return '';
}
