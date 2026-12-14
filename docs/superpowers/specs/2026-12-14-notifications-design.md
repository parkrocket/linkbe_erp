# 웹 알림 — 설계 (2026-12-14)

## 의도
Slack 채널 메시지는 흘러가 버리므로, 웹에서 **내가 처리하거나 알아야 할 일만** 모아 보고 읽음으로 정리한다. 피그마 '관리자PC_42_알림_패널'·'관리자PC_58_알림_전체'.

## 목표 / 하지 않을 것
- 목표: 상단 '알림 N' 버튼 → 패널(종류 탭·모두 읽음·전체 보기·최근 항목), `/notifications` 화면(최근 30일, 오늘·어제·이번 주·이전 묶음, 종류 탭·안 읽음 탭, 더 보기), 항목을 누르면 읽음 + 해당 화면 이동.
- 하지 않음(다음 단계): 알림 설정(받을 종류 고르기), 브라우저 푸시·실시간 소켓, 아직 없는 기능의 알림(근태 승인, 결제 기한, 견적서 메일).
- 실패로 보는 것: 권한 없는 사람에게 알림이 보이는 것, 알림 저장 실패가 원래 작업(문의 접수·결제·신청)을 실패시키는 것, 알림 본문에 연락처·비밀번호 등 민감 정보.

## 방법 (사용자가 1번 선택)
1. **알림 기록 테이블(선택)**: Slack을 보내는 자리에서 웹 알림 한 줄도 저장. 받는 사람은 권한(audience)으로, 읽음은 사람별 표. 개인 알림 가능.
2. 기존 데이터에서 계산: 테이블 거의 없음, 대신 개인 알림·항목별 읽음 불가 → 탈락.

## 데이터 (마이그레이션 `nodejs-server/migrations/2026-12-14-notification.sql` — 사용자가 운영 DB에 실행, 코드 배포 전)
- `lk_notification`: id, cp_id(NULL = 회사 구분 없는 홈페이지 데이터), audience(`admin`|`homepage`|`expense`|`workdoc`|`user`), target_mb_no(audience=user일 때), category(`inquiry`|`leave`|`pay`|`contract`|`system`), title(200), body(300), href(300), dedupe_key(UNIQUE, NULL 허용 — 같은 알림 두 번 방지), created_at. 인덱스 (created_at), (audience, cp_id, created_at).
- `lk_notification_read`: (notification_id, mb_no) PK, read_at.
- 90일 지난 알림·읽음은 매일 03:30 KST 삭제(운영만).

## 보이는 규칙 (서버가 판단, `req`의 권한 값 사용)
- admin: `req.userRole==='admin'` 이고 cp_id = 내 회사
- homepage: 관리자 또는 `req.userHomepage` (cp_id NULL)
- expense: `req.expenseApprover` 이고 cp_id = 내 회사
- workdoc: `req.workDoc` 이고 cp_id = 내 회사
- user: target_mb_no = 내 mb_no

## 처음 넣는 알림 (보내는 자리 → audience·category·이동)
| 일 | 자리 | audience | category | href |
|---|---|---|---|---|
| 새 문의 | publicHomepageController 문의 접수 | homepage | inquiry | /admin/homepage/inquiries?open=<id> |
| 결제 완료(카드·계좌이체) | kcpController 승인 성공 | homepage | pay | /admin/homepage/orders?open=<id> |
| 무통장 주문(입금 대기) | shopController 무통장 주문 | homepage | pay | /admin/homepage/orders?open=<id> |
| 가입 신청 | userController 가입 | admin | system | /admin/pending |
| 경비 기안 | workExpenseController create | expense | pay | /work/expense |
| 내 경비 상태 변경 | workExpenseController changeStatus(본인이 바꾼 건 제외) | user(기안자) | pay | /work/expense |
| 근태 신청(웹·Slack) | applyController.applyIn, slackController 신청 성공 | admin | leave | /admin/leaves |
| 계약 만료 D-60·D-30·D-7 | 새 매일 09:00 KST 크론(운영만), wk_site_contract run | workdoc | contract | /work/site-contracts |
- 문구는 Slack과 같은 뜻의 짧은 한국어(제목 = 무슨 일·누구, 본문 = 금액·날짜 등). 사용자 입력은 글자 그대로 저장, 화면이 글자로만 출력(HTML 해석 없음).
- 저장 실패는 기록만 하고 원래 응답에 영향 없음(Slack과 같음). 저장은 응답 뒤.
- 계약 만료 dedupe_key `site-contract:<id>:<end_date>:D-<n>`.

## API (로그인 필요, no-store)
- `GET /api/notifications?category=&unread=1&before=<id>` → `{ items: [{id, category, title, body, href, createdAt, read}], hasMore }` — 30일 안, 20건씩, id 내림차순.
- `GET /api/notifications/unread-count` → `{ count, byCategory }` (30일 안).
- `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`(보이는 것 전부) — 보이지 않는 id는 404.

## 화면
- TopBar: '알림' 버튼(안 읽은 수 있으면 빨간 점 + 숫자), 1분마다·화면 이동 때 건수 갱신. 누르면 오른쪽 위 패널(시안 42): 탭 전체·근태·문의·결제·계약, 최근 5건(안 읽음 파란 점·시간), 아래 '전체 보기 →'. '알림 설정' 줄은 이번엔 뺌.
- `/notifications`(시안 58): 탭 전체·안 읽음·문의·근태·결제·계약·시스템(건수는 안 읽은 수), 날짜 묶음, '이전 알림 더 보기', '모두 읽음으로 표시'.
- 모바일: 하단 탭은 그대로, 상단 바의 알림 버튼 → `/notifications`로 이동.

## 빌더에게 맡김
- 시간 표기(10분 전·어제 16:20·12/03)는 KST 기준 화면 계산.
- 점검 `scripts/checkNotification.js`(가짜 pool): 보이는 규칙(권한별), 남의 알림 읽음 404, 저장 실패가 throw하지 않음, dedupe.
