# 2단계 인증 설계 (2026-12-15)

피그마 Page 2_최종 '관리자PC_41_2단계_인증'(613:118539), 목록 칸은 '관리자PC_29'(613:115403).

## 의도
- 비밀번호가 새어도 본인 확인 없이는 hibye에 들어올 수 없게. 시안은 문자(SMS)지만 발송 업체가 아직 계약 전이라 **사용자 결정: 본인 Slack DM으로 6자리 번호**(나중에 문자로 보내는 곳만 바꿀 수 있게).

## 목표 / 하지 않음 / 실패로 보는 것
- 목표: 최고 관리자는 항상, 다른 직원은 계정별로 켠 사람만 — 비밀번호가 맞으면 Slack DM 번호 확인 후 로그인. 3분 유효, 다시 받기, 이 기기 30일 묻지 않기, 5번 틀리면 계정 10분 잠금. 계정·권한 목록·편집 패널에서 사용 여부.
- 하지 않음: 문자·인증 앱(OTP), 사이트 설정의 회사 전체 켜고 끄기, 백업 코드.
- 실패로 보는 것: 번호 없이 로그인 쿠키가 나가는 경로가 남는 것, 번호를 원문으로 저장·응답·로그에 남기는 것, 번호를 무한히 맞혀 볼 수 있는 것, 2단계 대상이 아닌 직원의 로그인이 바뀌는 것.

## 방식 (고른 안)
- **Slack DM** ← 사용자 선택. 버린 안: 문자(업체 계약 전 — 시작 불가), 인증 앱(처음 등록 화면이 더 필요, 시안 없음).

## 저장 (마이그레이션 `2026-12-15-two-factor.sql`, 사용자가 실행 — 코드 배포 전 필수: 로그인이 새 칸을 읽음)
- `lk_user.two_factor TINYINT(1) NOT NULL DEFAULT 0` — 최고 관리자는 값과 무관하게 항상 사용.
- `lk_login_challenge`: id CHAR(43)(무작위 토큰, 화면이 들고 다님), mb_no, code_hash CHAR(64)(sha256(토큰+번호)), remember TINYINT(1), expires_at, attempts INT, resend_count INT, last_sent_at, created_at. 쓰거나 무효가 되면 삭제. 하루 지난 행은 로그인 때 정리.
- `lk_login_device.trusted_until DATETIME NULL` — 이 기기 30일 묻지 않기(기기 = 기존 `hb_device` 쿠키).
- 비상 해제(Slack 장애로 최고 관리자도 못 들어올 때): 운영 DB에서 `UPDATE lk_login_device SET trusted_until = NOW() + INTERVAL 1 DAY WHERE mb_no = ? AND device_id = ?` 또는 일반 직원은 `two_factor = 0`. 최고 관리자 강제는 코드라 DB로 못 끔(필요하면 `user_role`을 잠시 member).

## 서버 (`utils/twoFactor.js` + `userController`)
- `POST /api/users/login`: 비밀번호·상태 확인까지 그대로. 그다음 2단계 대상(`user_role admin` 또는 `two_factor = 1`)이고 이 기기가 믿는 기기가 아니면(`trusted_until > NOW()` 이고 `trusted_until - 30일 >= pw_changed_at`) → 쿠키 없이 번호 발송 → `200 { loginSuccess:false, twoFactor:true, challenge, channel:'slack', expiresIn:180 }`. Slack 발송 실패면 `200 { loginSuccess:false, error:'Two factor unavailable' }` + `#hibye-관리` 알림(이름만).
- `POST /api/users/login/verify` (공개 경로): `{ challenge, code, trustDevice }` → 맞으면 로그인(쿠키 — remember는 비밀번호 단계 값), 기기 쿠키·새 기기 알림은 지금처럼, trustDevice면 그 기기 30일. 틀리면 `{ loginSuccess:false, error:'Invalid code', left }`, 5번째 틀리면 챌린지 삭제 + 계정 잠금(`loginfail:acct` 카운터를 한도로 채움 → 기존 `Too many attempts`, 10분) + `#hibye-관리`, 만료·없음 `Code expired`. 번호 비교는 `crypto.timingSafeEqual`.
- `POST /api/users/login/resend` (공개): `{ challenge }` → 30초 안 재요청 `Too soon`, 5번 넘으면 `Too many resends`, 아니면 새 번호·새 3분(시도 횟수는 유지).
- 번호: `crypto.randomInt(0, 1e6)` 6자리, 원문은 DM에만. DM 문구: `🔐 hibye 로그인 인증번호 123456 (3분 안에 입력). 본인이 아니면 무시하고 비밀번호를 바꿔 주세요.`
- 계정·권한 API: 목록·상세에 `twoFactor`(true|false)·`twoFactorRequired`(최고 관리자), 저장 body에 `twoFactor:boolean`(최고 관리자는 무시). 기록 요약에 `2단계 인증 켬/끔`.

## 화면 (hibye-web)
- 로그인 화면: 응답에 `twoFactor`가 오면 같은 카드 안에서 시안 41 단계로 전환 — '2단계 인증'(primary) 제목 '인증번호를 입력해주세요', 설명 'Slack DM으로 보낸 6자리 번호를 3분 안에 입력해주세요.', 6칸(붙여넣기·숫자만·자동 다음 칸·지우면 앞 칸), 남은 시간(빨강 mm:ss)·'번호 다시 받기', '이 기기에서 30일 동안 묻지 않기'(기본 체크), 확인, 안내 상자 '5번 틀리면 10분 동안 로그인할 수 없어요. Slack DM이 오지 않으면 최고 관리자에게 요청해주세요.', '← 다른 계정으로 로그인'. 6자리를 다 넣으면 자동 확인. 시간이 지나면 '번호 다시 받기'만.
- 계정·권한 목록 2단계 인증 칸: 사용 / 미사용 / 사용(필수). 편집 패널에 '2단계 인증' 스위치(최고 관리자는 켜진 채 잠김).

## 점검
- `scripts/checkTwoFactor.js`(가짜 pool·Slack): 대상 아님 → 바로 로그인, 대상 → 쿠키 없음·DM 1건·응답에 번호 없음, 맞는 번호 → 쿠키, 틀림 4번 left 감소·5번째 잠금, 만료, 재사용 불가, 다시 받기 30초·5번, 믿는 기기 30일·비밀번호 변경 후 무효, Slack 실패 → Two factor unavailable.
- checkAuth: verify·resend는 공개(401 아님, 잘못된 챌린지 → Code expired). checkPermission: twoFactor 저장.
