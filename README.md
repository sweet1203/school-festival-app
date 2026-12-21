# 학교 축제 웹앱 (초안)

전교생 500명이 휴대폰으로 쓰는 축제 앱입니다. 인터넷에 올리는 방법은 [배포안내.md](배포안내.md)에 있습니다. 이 저장소에는 예시 자료만 있고, 실제 학생 정보나 비밀번호는 없습니다.

## 실행

Node.js 24 이상이 필요합니다. 처음에는 예시 자료를 채운 뒤 실행합니다.

```bash
npm install
npm run reset
npm start
```

| 화면 | 주소 | 쓰는 사람 |
|---|---|---|
| 학생 | http://localhost:4173 | 학번 + 닉네임 + 비밀번호 4자리 |
| 부스 담당 | http://localhost:4173/staff | 부스 담당 코드 |
| 관리자 | http://localhost:4173/admin | 관리자 코드 |
| 무대 화면 (강당 스크린) | http://localhost:4173/screen | 관리자 코드 |

접속 코드는 `data/시연계정.txt`에 있습니다. 이 파일과 `.env.local`은 다른 사람에게 보내지 마세요.

- `npm run reset` 예시 데이터로 되돌리기 (**지금까지의 기록이 모두 지워집니다**)
- `npm run reset:empty` 부스와 공연만 넣고 예시 학생·인원·참가자는 빼기 (마찬가지로 모두 지워집니다). 두 명령 모두 앱을 끈 상태에서 실행합니다.
- `npm run lan` 같은 와이파이의 휴대폰에서 열어보기. 이때 앱 안의 카메라는 작동하지 않으므로(https 필요) 코드를 입력하거나 휴대폰 기본 카메라로 QR을 찍습니다.
- `npm test` 중복투표, 권한, 동시 접속 검사 (예시 데이터와 별도로 실행)

## 규칙

- **투표:** 라운드마다 학번당 1표. 데이터베이스가 (라운드, 학번)을 하나만 허용합니다. 투표했다는 사실만 학번과 함께 저장하고, 누구를 뽑았는지는 저장하지 않습니다.
- **무대 화면:** 투표, 개표, 발표를 강당 스크린에 보여줍니다. 적은 표부터 탈락하고 동점은 함께 처리합니다. 우승자가 나오는 순간 학생 휴대폰에도 공개됩니다.
- **스탬프:** 부스 코드는 1분마다 바뀌고, 바로 앞 코드까지만 받습니다. 부스마다 한 번만 찍힙니다.
- **비상용 인쇄 QR:** 관리자 설정에서 켰을 때만 작동합니다.
- **로그인:** 비밀번호를 5번 틀리면 5분간 막힙니다. 관리자가 풀 수 있습니다.
- **닉네임:** 한글·영문·숫자 2~8자, 중복 불가. 금지어는 `lib/nickname.js`에 있고 관리자 화면에서 추가할 수 있습니다.
- **행운권:** 정한 수 이상 스탬프를 모은 학생 중에서 같은 확률로 뽑습니다. 한 학생은 한 번만 당첨되고, 자리에 없으면 다시 뽑습니다. 추첨 인원은 학생에게 보내지 않습니다.
- **축제 후:** 관리자 화면에서 학번과 모든 활동 기록을 지웁니다.

## 파일

- `sql/schema.sql` 데이터베이스 표와 투표·추첨 처리
- `lib/db.js` 데이터베이스 연결. `DATABASE_URL`이 있으면 Supabase, 없으면 내 컴퓨터의 `data/pg`
- `lib/store.js` 데이터 읽고 쓰기
- `api/index.js`, `vercel.json` Vercel 설정
- `lib/api.js` 요청 처리와 권한
- `lib/nickname.js` 닉네임 규칙과 금지어
- `lib/codes.js` 비밀번호, 부스 코드, 로그인
- `lib/content.js`, `lib/seed.js` 부스·공연 자료와 예시 학생 채우기
- `lib/deploy-files.js` 배포할 때 붙여 넣을 파일 만들기
- `content/sample.json` 예시 부스와 공연
- `public/app.js` 학생 화면 (`ZONES`에 건물 구조가 있습니다)
- `public/staff.js`, `public/admin.js` 운영 화면

## 우리 학교 자료 넣기

`content/sample.json`을 `data/festival.json`으로 복사해 고친 뒤 `npm run reset:empty`를 실행합니다. `data/` 폴더와 `.env.local`은 `.gitignore`에 있어 저장소에 올라가지 않습니다. 학생 이름, 학번, 비밀번호는 이 폴더 밖에 두지 마세요.

## 사용한 라이브러리

- [jsQR](https://github.com/cozmo/jsQR) 1.4.0 (Apache License 2.0)
- [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 1.4.4 (MIT License)

라이선스 전문은 `public/vendor/`에 있습니다.
