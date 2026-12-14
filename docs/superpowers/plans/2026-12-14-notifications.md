# 웹 알림 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Slack을 보내는 자리에서 웹 알림을 저장하고, 상단 알림 패널·`/notifications` 화면에서 권한별로 보고 읽음 처리한다.

**Architecture:** `lk_notification`(+ 사람별 `lk_notification_read`) — 모델 `notificationModel.js`가 저장·보이는 규칙·목록·읽음, `utils/notify.js`가 "실패해도 throw 안 하는" 저장 함수. API `/api/notifications*`. 화면은 TopBar 버튼+패널, `/notifications` 페이지.

**Tech Stack:** Express + mysql2, node-cron(Asia/Seoul), Next.js 16 client components.

**Spec:** `docs/superpowers/specs/2026-12-14-notifications-design.md`

## Global Constraints
- 보이는 규칙: admin = 관리자 & cp_id 같음 / homepage = 관리자 또는 홈페이지 권한(cp_id NULL) / expense = 경비 승인 권한 & cp_id / workdoc = 업무 문서 권한 & cp_id / user = target_mb_no = 내 mb_no. 모든 목록·건수는 30일 안.
- 알림 저장 실패는 기록만, 원래 응답·흐름에 영향 없음. 저장은 응답 뒤.
- category: `inquiry|leave|pay|contract|system`. 제목 200·본문 300·href 300자에서 자름. href는 `/`로 시작하는 앱 안 주소만.
- API 응답 `Cache-Control: no-store`, 목록 20건씩.
- 운영 DB 변경은 사용자가 실행 — 마이그레이션 파일만 만들고, 코드 배포 전에 실행 요청.
- 한국어 주석·4칸·작은따옴표·세미콜론.

## Review Focus
- 다른 회사(cp_id 다름) 관리자에게 admin 알림이 보이지 않아야 함 — Task 1 점검.
- 남의 user 알림 id로 읽음 요청 → 404 — Task 2 점검.
- 알림 저장 중 DB 오류 → 문의 접수 등 원래 API는 성공 — Task 1(notify 삼킴) 점검.
- 계약 만료 크론을 하루 두 번 돌려도 같은 알림 1개 — Task 3(dedupe) 점검.
- 알림 제목에 `<script>` → 화면은 글자 그대로 — Task 4(React 텍스트 출력, dangerouslySetInnerHTML 금지).

---

### Task 1: 테이블·모델·저장 함수

**Files:**
- Create: `nodejs-server/migrations/2026-12-14-notification.sql`, `nodejs-server/src/models/notificationModel.js`, `nodejs-server/src/utils/notify.js`, `nodejs-server/scripts/checkNotification.js`

**Interfaces:**
- Produces:
  - `notify({ cpId: number|null, audience, targetMbNo?: number, category, title, body?, href, dedupeKey? }): Promise<void>` — 절대 throw 안 함(console.error).
  - `Notification.add(n)`(INSERT IGNORE — dedupe), `Notification.visible(who)` → `{ sql, params }` WHERE 조각, `who = { cpId, mbNo, admin, homepage, expense, workdoc }`
  - `Notification.list(who, { category?, unread?: boolean, before?: number, size=20 })` → `{ items, hasMore }` (items: id, category, title, body, href, created_at, read 0/1)
  - `Notification.unreadCount(who)` → `{ count, byCategory: Record<category, number> }`
  - `Notification.markRead(who, id)` → boolean(보이는 알림이면 true), `Notification.markAllRead(who)` → 처리 수
  - `Notification.purge(days=90)`
- 테이블: 스펙 '데이터' 그대로. 문자 칸 JOIN 없음(id·mb_no 숫자만).

- [ ] **Step 1:** checkNotification.js(가짜 pool) — `visible` 에 관리자 아닌 사람은 `audience = 'admin'` 조건이 없음; 다른 cp는 params로 걸러짐(cp_id = ? 에 내 cpId); homepage 권한자만 `cp_id IS NULL` 조건; `notify` 가 pool 오류에도 resolve; `add` SQL이 `INSERT IGNORE`; 제목 201자 → 200자 저장; href가 `https://`면 저장하지 않음(throw 없이 무시).
- [ ] **Step 2:** 실행 → 실패 확인. **Step 3:** 구현. **Step 4:** 통과. **Step 5:** 커밋 `feat: 웹 알림 테이블·모델·저장 함수`.

### Task 2: 알림 API

**Files:**
- Create: `nodejs-server/src/controllers/notificationController.js`, `nodejs-server/src/routes/notification.js`
- Modify: `nodejs-server/src/models/userModel.js`(findStatusById에 mb_no), `nodejs-server/src/middlewares/requireAuth.js`(`req.userMbNo`), `nodejs-server/src/index.js`(`app.use('/api/notifications', …)`), `nodejs-server/scripts/checkAuth.js`(401), `checkNotification.js`

**Interfaces:**
- Produces: `GET /api/notifications?category&unread=1&before` → `{ items:[{id,category,title,body,href,createdAt,read}], hasMore }`, `GET /api/notifications/unread-count` → `{count, byCategory}`, `POST /api/notifications/:id/read` → `{ok:true}` | 404 `Not found`, `POST /api/notifications/read-all` → `{ok:true, count}`
- `who` 는 req에서: `{ cpId:req.userCpId, mbNo:req.userMbNo, admin:req.userRole==='admin', homepage: admin||req.userHomepage, expense:req.expenseApprover, workdoc:req.workDoc }`

- [ ] **Step 1:** 점검 추가 — 잘못된 category·before → 400; markRead false → 404; 응답 no-store; createdAt 칸 이름. **Step 2:** 실패 확인 → 구현 → 통과(checkNotification, checkAuth 로컬). **Step 3:** 커밋 `feat: 알림 API`.

### Task 3: 알림 보내기 + 크론

**Files:**
- Modify: `publicHomepageController.js`(문의), `kcpController.js`(결제 완료), `shopController.js`(무통장), `userController.js`(가입), `workExpenseController.js`(기안·상태), `applyController.js`(웹 근태), `slackController.js`(Slack 근태)
- Create: `nodejs-server/src/controllers/notificationCron.js`(매일 09:00 계약 만료 D-60·30·7, 매일 03:30 90일 정리) — index.js 운영 크론 목록에 추가

**Interfaces:**
- Consumes: Task 1 `notify(...)`. 문구·audience·href는 스펙 표 그대로. 근태는 신청 날짜들을 `MM/DD` 쉼표로, 제목 `<종류> 신청 · <이름>`.
- `notificationCron.contractAlerts(today: 'YYYY-MM-DD')` 외부에서 부를 수 있게 export(점검용).

- [ ] **Step 1:** checkNotification에 크론 점검 — D-60·30·7인 run 계약만, dedupeKey `site-contract:<id>:<end>:D-<n>`. 기존 점검(checkInquiry·checkRegister·checkExpense·checkApply·checkSlackApply·checkKcpReturn·checkShopOrder)이 그대로 통과(알림 모듈은 pool 가짜라 조용히 실패해도 됨).
- [ ] **Step 2:** 구현·점검 통과. **Step 3:** 커밋 `feat: 문의·결제·가입·경비·근태·계약 만료 알림 저장`.

### Task 4: 화면 — 상단 알림 패널·알림 화면

**Files:**
- Create: `hibye-web/src/lib/notifications.ts`(+test), `hibye-web/src/components/layout/NotificationBell.tsx`, `hibye-web/src/app/(member)/notifications/page.tsx`, `hibye-web/src/components/notifications/NotificationsPage.tsx`
- Modify: `ShellParts.tsx`(TopBar에 벨, Suspense)

**Interfaces:**
- `lib/notifications.ts`: `CATEGORY_LABEL`, `timeLabel(createdAt: string, now: number): string`(1시간 안 'N분 전', 오늘 'N시간 전', 어제 '어제 HH:mm', 그 전 'MM/DD' — KST), `dayGroup(createdAt, now): '오늘'|'어제'|'이번 주'|'이전'`.
- [ ] **Step 1:** test — timeLabel·dayGroup 경계(KST 자정, 59분·60분). **Step 2:** 구현. **Step 3:** 벨(1분마다·경로 바뀔 때 건수, 데스크톱은 패널 — 탭 전체·근태·문의·결제·계약, 최근 5건, 모두 읽음, 전체 보기 / 모바일은 /notifications 링크), 알림 화면(탭·묶음·더 보기·모두 읽음). **Step 4:** typecheck·lint·test(PowerShell), 로컬 화면. **Step 5:** 커밋 `feat: 상단 알림 패널·알림 화면`.
