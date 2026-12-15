# 사이트 설정 2 — 로그인 보호 설계 (2026-12-15)

## 의도
hibye.kr 직원 로그인에 실패 횟수 제한이 없어 비밀번호를 무한 대입할 수 있음 → 실패가 반복되면 IP를 잠시 자동 차단. 그리고 처음 보는 기기에서 로그인하면 본인에게 알려 계정 도용을 빨리 알아채게 함. 피그마 '관리자PC_35-1' 오른쪽 '로그인 보호' 카드. 해외 IP 막기는 사용자 결정으로 제외(나라 판별 데이터 없음).

## 목표 / 하지 않을 것 / 실패
- 목표: (1) 같은 IP 15분 안 5회 실패 → 30분 자동 차단(숫자는 설정), 차단 IP 목록에 '자동 · ~시각까지'로 보이고 해제 가능, `#hibye-관리` 알림. 같은 계정 15분 10회 실패 → 그 계정 로그인 잠시 거절(IP 바꿔 가며 시도 대비). (2) 처음 보는 브라우저로 로그인 → 본인에게 Slack DM + hibye 알림(브라우저·OS·시각). 관리 화면 스위치·숫자 저장(최고 관리자).
- 하지 않음: 해외 IP 막기, 문자 알림, 기기 목록 관리 화면.
- 실패: 사무실 IP·서버 자신이 자동 차단되는 것, 기존 수동 차단(영구)이 자동 차단 만료로 풀리는 것, 처음 배포 직후 모든 직원에게 '새 기기' 알림이 쏟아지는 것, 로그인 응답으로 계정 존재 여부가 드러나는 것.

## 방법
1. **기존 차단 IP 표에 만료 칸 + 메모리 실패 카운터(선택)**: 실패 횟수는 지금 쓰는 프로세스 메모리 제한(`utils/rateLimit.js`, pm2 1개 전제), 차단은 `lk_blocked_ip`에 `expires_at`을 넣어 기존 차단 미들웨어·화면 차단을 그대로 씀. 기기는 오래 가는 무작위 쿠키 + 직원별 기기 표.
2. 실패 기록을 DB에 쌓기: 정확하지만 표·정리 크론이 더 필요 → 지금 규모엔 과함.

## 데이터 (마이그레이션 `2026-12-15-login-protect.sql`, 사용자 실행·코드 배포 전)
- `lk_blocked_ip` + `expires_at DATETIME NULL`(NULL = 영구, 수동 차단). 자동 차단 행: cp_id = 0, created_by = 'system', reason '로그인 실패 반복'. 이미 영구 차단된 IP는 그대로.
- `lk_login_device`(mb_no, device_id CHAR(36), user_agent VARCHAR(255), first_seen, last_seen, PK(mb_no, device_id)).
- 설정은 `hp_site_setting` 키 `login_protect` JSON { autoBlock: true, maxFails: 5(3~20), windowMin: 15(5~60), blockMin: 30(5~1440), newDeviceAlert: true } — 서버 60초 메모리 캐시, 없으면 기본값.

## 동작
- 로그인 실패(없는 계정·틀린 비밀번호 모두) → IP 카운터 +1, 계정 카운터 +1. IP가 한도에 닿으면 자동 차단(보호 IP 제외)하고 캐시 무효화·`#hibye-관리`. 계정 카운터가 10회면 비밀번호 확인 전에 `{ loginSuccess:false, error:'Too many attempts' }`(계정이 없어도 같은 응답 — 존재 노출 없음). 성공하면 그 IP·계정 카운터 지움.
- 자동 차단된 IP는 기존 미들웨어가 403 `Blocked ip`(만료되면 자동 해제 — 목록 읽을 때 `expires_at IS NULL OR > NOW()`), 만료 지난 자동 행은 목록 읽을 때 지움.
- 로그인 성공 → 쿠키 `hb_device`(httpOnly, 400일, 없으면 새 UUID). 그 직원 기기 기록이 하나도 없으면 기록만(첫 로그인·배포 직후 조용히), 기록이 있는데 이 기기가 처음이면 기록 + 알림(설정 켜짐일 때). 다른 기기는 last_seen만 갱신.

## API·화면
- `GET/POST /api/admin/login-protect`(requireAdmin, no-store), 차단 IP 목록 응답에 `expiresAt`·자동 여부, 회사 0번(자동) 행도 보임.
- hibye-web '사이트 설정 › 보안': 차단 IP 카드 옆 '로그인 보호' 카드(스위치 2개 + 숫자 3개 + 저장), 차단 목록 '자동 · ~MM-DD HH:mm'. 로그인 화면 문구: 'Too many attempts' → "로그인 시도가 너무 많아요. 잠시 뒤 다시 시도해 주세요.", 403 Blocked ip → "이 네트워크에서는 잠시 로그인할 수 없어요."

## 빌더에게 맡김
- 브라우저·OS 이름은 User-Agent에서 간단히(Chrome·Edge·Safari·Firefox / Windows·macOS·iPhone·Android).
- 점검 `scripts/checkLoginProtect.js`(가짜 pool·slack·slackDm): 5회째 자동 차단·보호 IP 제외·영구 차단 유지·계정 10회 같은 응답·성공 시 초기화·첫 기기 조용히·새 기기 DM/알림·설정 검증.
