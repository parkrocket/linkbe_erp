# 사이트 설정 3 — 연동(상태 보기·연결 테스트) 설계 (2026-12-15, 짧은 설계)

- 의도: 외부 연결(Slack·Google 캘린더·KCP 결제·메일)이 살아 있는지 한눈에 보고, 문제가 생기면 관리자가 바로 '연결 테스트'로 확인. 피그마 '관리자PC_35'.
- 하지 않음(사용자 합의): 비밀값(토큰·키·비밀번호) 보기·바꾸기(서버 .env + GitHub Secrets에서만), 채널 이름 바꾸기, 연동 켜고 끄기 스위치, 문자·무료 점검(준비 중 카드만).
- 방법: 서버가 .env 값이 있는지만 보고 상태를 만듦(값은 내보내지 않음 — 보내는 메일 주소·결제 환경 live/test·채널 이름처럼 비밀이 아닌 것만). 테스트는 실제로 한 번 연결: Slack `auth.test` + #hibye-관리 시험 메시지, 캘린더 `calendars.get`(캘린더 이름), KCP 준비 상태(프로그램·키·환경 — 실제 결제 없음), 메일 SMTP `verify`(설정 없으면 '설정 필요'). 8초 넘으면 실패.
- API: `GET /api/admin/integrations`, `POST /api/admin/integrations/:name/test`(slack|calendar|payment|mail) — requireAdmin, no-store, 실패 이유는 짧은 한국어(외부 오류 원문은 서버 로그만).
- 화면: '사이트 설정' 탭에 '연동' `/admin/site/integrations` — 카드 6개(상태 배지·정보 줄·연결 테스트·결과), 문자·무료 점검은 '준비 중'.
- 점검 `scripts/checkIntegrations.js`(가짜 클라이언트): 상태에 비밀값 없음, 테스트 성공/실패·시간 초과, 알 수 없는 이름 404.
