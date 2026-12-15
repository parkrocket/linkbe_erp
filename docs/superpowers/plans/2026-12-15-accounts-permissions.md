# 계정·권한 묶음 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 사람별 스위치 5개를 메뉴별 보기/수정 권한 + 권한 묶음 + 개별 조정으로 바꾸고, 계정·권한 화면(29·31·32·32-1)과 권한 없음·요청 화면(33·33-1)을 만든다.

**Architecture:** 묶음(`lk_perm_group`)·연결(`lk_user_perm_group`)·개별 조정(`lk_user.perm_override`)을 저장하고 `requireAuth`가 요청마다 `req.perms`를 계산. 서버는 `requireMenu(키)` 하나로 GET=보기·그 밖=수정 검사. 화면은 `/users/auth`의 `perms`만 보고 메뉴·페이지·버튼을 정함.

**Tech Stack:** Express + mysql2(nodejs-server), Next.js 16 App Router + TS + Tailwind 4(hibye-web), vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-accounts-permissions-design.md`

## Global Constraints
- 메뉴 키(이 순서·이 이름 그대로): `home, vaca, calendar, expense, contracts, ledger, siteContracts, clients, inquiries, shop, recruit, board, popup, pending, members, leaves, balances, org, site, workSettings, accounts`
- 고정 키 `home, vaca, calendar`는 모든 승인 직원이 edit, 저장 값에서 무시. `accounts`는 최고 관리자(user_role admin)만 — 묶음·개별에 넣으면 400 `invalid`.
- 단계 값: 묶음 `'view'|'edit'`(없으면 없음), 개별 조정 `'none'|'view'|'edit'`.
- 직원(기본) 묶음에 거래처 접속정보 없음(사용자 결정).
- 배포 직후 모든 사람의 접근 범위가 지금과 같아야 함(옮기기 SQL).
- 거절 응답 403 `{ error: 'No permission', menu: <키> }`. 동시 수정 409 `Permission changed`, 쓰는 묶음 삭제 409 `In use`.
- 들여쓰기 4칸·작은따옴표·세미콜론·한국어 주석, 커밋 "타입: 내용"(한국어). 공개 저장소 — 이메일·개인정보·비밀값 금지.
- 운영 DB 마이그레이션은 사용자가 실행, **코드 배포 전**.

## Review Focus
- 보기만 가진 사람이 저장 요청을 직접 보냄(화면 우회) → 서버 403. (Task 2 `checkPermission` 'view로 POST 거절')
- 개별 조정으로 묶음 권한을 '없음'으로 뺀 사람 → 묶음이 edit여도 그 메뉴 403·메뉴 숨김. (Task 1 테스트 'none이 묶음을 덮음')
- 최고 관리자 묶음을 빼서 0명이 되는 저장, 자기 자신 저장 → 400. (Task 4 테스트)
- 같은 사람·같은 메뉴 권한 요청 반복 → 하루 1건 알림. (Task 4 테스트 dedupe)
- 경비: 경비 권한 없는 직원은 자기 경비만 목록·상세, 다른 사람 경비 id → 404(지금과 같음). (Task 2 테스트)

---

### Task 1: 마이그레이션 + 권한 계산 핵심

**Files:**
- Create: `nodejs-server/migrations/2026-12-15-permission.sql`
- Create: `nodejs-server/src/utils/permissions.js`
- Create: `nodejs-server/scripts/checkPermission.js`

**Interfaces:**
- Produces: `MENUS`(배열 `{ key, label, group }` — group `'내 업무'|'웹사이트'|'직원'|'설정'`), `FIXED = ['home','vaca','calendar']`, `rank(level) → 0|1|2`, `effectivePerms({ isSuper, groups: Array<object>, override: object|null }) → { [key]: 'view'|'edit' }`, `cleanGroupPerms(obj) → object|null`(잘못이면 null), `cleanOverride(obj) → object|null`, `can(perms, key, level='view') → boolean`.

- [ ] **Step 1: 실패하는 점검 작성** — `checkPermission.js`에 assert:
  - `effectivePerms({isSuper:true, groups:[], override:null})` → 모든 키 `'edit'`(accounts 포함)
  - 묶음 두 개 `{inquiries:'view'}`, `{inquiries:'edit', shop:'view'}` → `inquiries:'edit', shop:'view'`, 고정 키 3개 `'edit'`, `accounts` 없음
  - override `{inquiries:'none', ledger:'view'}` → inquiries 없음, ledger `'view'`
  - `cleanGroupPerms({accounts:'edit'})` → null, `{home:'edit'}` → `{}`(고정 키 버림), `{foo:'edit'}` → null, `{ledger:'none'}` → null
  - `cleanOverride({clients:'none'})` → `{clients:'none'}`, `{accounts:'view'}` → null
  - `can({ledger:'view'}, 'ledger', 'edit')` false, `can({ledger:'edit'}, 'ledger')` true
- [ ] **Step 2: 실행해 실패 확인** — `node scripts/checkPermission.js` → `Cannot find module '../src/utils/permissions'`
- [ ] **Step 3: `utils/permissions.js` 구현** — 위 Interfaces 그대로. 합치기는 키별 최대 rank, override가 있으면 그 값으로 바꿈('none'이면 키 삭제), 마지막에 FIXED를 edit로.
- [ ] **Step 4: 통과 확인** — `checkPermission: 1단계 통과` 출력
- [ ] **Step 5: 마이그레이션 SQL 작성** — 위 설계 '저장'·'옮기기' 그대로:
  - `CREATE TABLE lk_perm_group (id INT AUTO_INCREMENT PK, cp_id INT NOT NULL, name VARCHAR(40) NOT NULL, kind ENUM('base','super','custom') NOT NULL DEFAULT 'custom', perms JSON NOT NULL, sort_order INT NOT NULL DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, KEY (cp_id))` — 기본 정렬 규칙 지정 `COLLATE utf8mb4_general_ci`(lk_user와 JOIN 대비)
  - `lk_user_perm_group (mb_no INT, group_id INT, PRIMARY KEY (mb_no, group_id), KEY (group_id))`
  - `lk_perm_log (id, cp_id, actor_mb_no, target_type ENUM('user','group'), target_id INT, summary VARCHAR(300), before_json JSON NULL, after_json JSON NULL, created_at, KEY (cp_id, created_at))`
  - `ALTER TABLE lk_user ADD perm_override JSON NULL, ADD perm_updated_at DATETIME NULL`
  - 회사별(`SELECT cp_id FROM lk_company`) 묶음 6개 INSERT: 직원(기본) base `{}`, 최고 관리자 super `{}`, 영업·상담 `{"contracts":"edit","siteContracts":"edit","inquiries":"edit","shop":"edit"}`, 콘텐츠·디자인 `{"recruit":"edit","board":"edit","popup":"edit"}`, 인사 `{"pending":"edit","members":"edit","leaves":"edit","balances":"edit","org":"edit"}`, 경영지원 `{"ledger":"edit","expense":"edit"}`
  - admin 아닌 사람 perm_override = 예전 스위치 합(`JSON_MERGE_PATCH`로 홈페이지 → inquiries·shop·recruit·board·popup, 업무 문서 → contracts·ledger·siteContracts, expense_approver → expense, client_secret_access → clients, 모두 'edit'), 하나도 없으면 NULL
  - 알림 audience: `ALTER TABLE lk_notification MODIFY audience VARCHAR(20) NOT NULL` 후 href로 바꾸기(`/admin/pending%`→pending, `/admin/leaves%`→leaves, `/admin/homepage/inquiries%`→inquiries, `/admin/homepage/orders%`→shop, `/admin/recruit%`→recruit, `/work/expense%`→expense, `/work/site-contracts%`→siteContracts, `/admin/blocked-ips%`·`/admin/site%`→site, 나머지 user 아닌 것→accounts)
  - 파일 맨 위 주석: 실행 순서(코드 배포 전), 되돌리기(DROP 3개 + ALTER DROP COLUMN 2개)
- [ ] **Step 6: Commit** — `feat: 권한 묶음 마이그레이션·권한 계산`

### Task 2: 요청마다 권한 계산 + 서버 검사 교체

**Files:**
- Create: `nodejs-server/src/models/permissionModel.js`, `nodejs-server/src/middlewares/requireMenu.js`
- Modify: `src/models/userModel.js`(findStatusById 예전 칸 빼고 perm_override), `src/middlewares/requireAuth.js`, `src/index.js`, `src/routes/admin.js`, `src/routes/work.js`, `src/routes/adminHomepage.js`, `src/routes/adminShop.js`, `src/routes/adminRecruit.js`, `src/controllers/workExpenseController.js`, `src/controllers/searchController.js`, `src/controllers/adminController.js`(changeStatus 단계별 검사)
- Delete: `src/middlewares/requireHomepage.js`, `requireWorkDoc.js`, `requireClientSecret.js`
- Test: `scripts/checkPermission.js`(2단계), 기존 check*(가짜 계정에 perms)

**Interfaces:**
- Consumes: Task 1 `effectivePerms`, `can`
- Produces: `Permission.groupsFor(mbNo) → Array<perms object>`(base 묶음 + 연결된 custom; 회사 범위), `req.perms`, `requireMenu(key, level?)`(level 생략 = GET·HEAD는 'view', 그 밖 'edit'), `requireAnyMenu(keys, level?)`

- [ ] **Step 1: 실패하는 점검 추가** — 가짜 req/res로: `{ledger:'view'}`인 req가 GET 통과·POST 403 `{error:'No permission', menu:'ledger'}`, `requireMenu('clients','view')`는 POST도 통과, `requireAnyMenu(['board','popup'])` POST는 popup edit면 통과; 가짜 pool로 requireAuth가 `req.perms`를 채우고 admin은 accounts edit.
- [ ] **Step 2: 실패 확인** — `node scripts/checkPermission.js` → `Cannot find module '../src/middlewares/requireMenu'`
- [ ] **Step 3: 구현**
  - `requireAuth`: 계정 조회 뒤 `req.perms = effectivePerms({ isSuper: role==='admin', groups: await Permission.groupsFor(mb_no, cp_id), override: account.perm_override })`(JSON 문자열이면 parse). `req.userHomepage/workDoc/expenseApprover/clientSecret` 삭제.
  - 라우트 배치:
    - index.js: `/api/admin/homepage`·`/api/admin/shop`·`/api/admin/recruit`에서 requireHomepage 제거(라우터 안에서 검사), `/api/admin`의 `requireAdmin` 제거
    - adminHomepage: `/posts`·`/faqs` → board, `/popups`·`/pages` → popup, `/inquiries`·`/summary` → inquiries, `POST /files` → `requireAnyMenu(['board','popup','recruit'],'edit')`
    - adminShop: 전체 → shop / adminRecruit: 전체 → recruit
    - admin.js: `/users`·`/users/:mbNo` GET → `requireAnyMenu(['members','pending'])`, `/users/:mbNo/profile` → members, `/users/:mbNo/status` → `requireAnyMenu(['members','pending'],'edit')` + 컨트롤러에서 pending에서의 전이는 pending edit, 그 밖은 members edit 확인, `DELETE /users/:mbNo` → pending, `/summary` → 로그인만(건수는 컨트롤러가 권한별로 0), `/anniversaries` → members, `/balances*` → balances, `/leaves*` → leaves, `/org*` → org, `/blocked-ips`·`/site-settings`·`/login-protect`·`/integrations*` → site, `/client-secret-key/reveal` → requireAdmin, `/users/:mbNo/role`·`/permission` 라우트·컨트롤러 삭제
    - work.js: `/site-contracts` → siteContracts, `/contracts`·`/boards` → contracts, `/ledger` → ledger, `GET /accounts` → `requireAnyMenu(['ledger','workSettings'])`, `POST·DELETE /accounts*` → workSettings, `GET /doc-settings*` → `requireAnyMenu(['contracts','workSettings'])`, 쓰기 → workSettings, `/clients` → clients(reveal 2개·`GET files` 는 'view'). 경비 라우트는 그대로(로그인).
  - 경비: `req.expenseApprover` → `can(req.perms,'expense')`(목록 전체·상세), 상태 변경은 `can(req.perms,'expense','edit')`, 응답 `canApprove`도 edit 기준.
  - 검색: who = `{ inquiries: can('inquiries'), shop: can('shop'), contracts: can('contracts'), clients: can('clients'), members: can('members') }`로 모델 조건 이름 맞춰 바꿈.
  - adminController.summary: pending 건수는 pending 보기, 나머지 건수도 해당 메뉴 보기일 때만.
- [ ] **Step 4: 통과 확인** — `checkPermission` 2단계 통과, 그리고 기존 점검 전부: `for f in checkAuth checkAdmin checkWorkAuth checkExpense checkClient checkSearch checkAdminHomepage checkShopAdmin checkRecruit checkContract checkLedger checkDocSettings checkSiteContract checkWorkBoard checkSiteSetting checkLoginProtect checkIntegrations checkIpBlock checkAdminLeaves; do node scripts/$f.js || echo FAIL $f; done` → FAIL 없음(가짜 계정 행에 `perm_override`·가짜 groupsFor를 넣도록 고침)
- [ ] **Step 5: Commit** — `feat: 서버 권한 검사를 메뉴별 보기/수정으로 교체`

### Task 3: 알림을 메뉴 권한으로

**Files:**
- Modify: `src/utils/notify.js`(AUDIENCES = MENUS 키 + 'user'), 호출부 전부(`grep -rn "audience:" src`), `src/models/notificationModel.js`(visible), `src/controllers/notificationController.js`, `scripts/checkNotification.js`

**Interfaces:**
- Consumes: Task 2 `req.perms`
- Produces: `Notification.visible(who)` — who = `{ cpId, mbNo, menus: string[] }`(보기 이상인 키), 조건 `(n.audience IN (?) AND (n.cp_id = ? OR n.cp_id IS NULL)) OR (n.audience='user' AND n.target_mb_no=?)`

- [ ] **Step 1: checkNotification 고침** — inquiries 보기만 있는 사람은 inquiries 알림만, leaves 알림은 안 보임, `notify({audience:'homepage'})`는 저장 안 됨(잘못된 audience).
- [ ] **Step 2: 실패 확인** — `node scripts/checkNotification.js` FAIL
- [ ] **Step 3: 구현** — 호출부 audience 바꾸기: 가입 → pending, 근태(notifyLeave) → leaves, 문의 → inquiries, 결제 완료·무통장 → shop, 채용 → recruit, 경비 기안 → expense, 계약 만료 → siteContracts, 자동 차단 → site. 홈페이지 알림의 `cp_id IS NULL`은 그대로 허용.
- [ ] **Step 4: 통과 확인** — `node scripts/checkNotification.js` 통과
- [ ] **Step 5: Commit** — `feat: 웹 알림을 메뉴 권한 기준으로`

### Task 4: 계정·권한 API + 권한 요청 API

**Files:**
- Create: `src/controllers/permissionController.js`, `src/routes/permission.js`
- Modify: `src/models/permissionModel.js`, `src/index.js`(`/api/admin/permissions` → requireAdmin + 라우터, `POST /api/permissions/request` → 로그인)
- Test: `scripts/checkPermission.js`(3단계), `scripts/checkAuth.js`(새 API 무인증 401, 직원 403)

**Interfaces:**
- Consumes: Task 1 `cleanGroupPerms`, `cleanOverride`, `effectivePerms`; `notify`, `slackEscape`
- Produces (모두 no-store, 회사 범위):
  - `GET /api/admin/permissions/users` → `{ users: [{ mbNo, name, email, dept, status, isSuper, groupIds, override, extraCount, removedCount }] }`(거절 제외, 순서: 대기 → 승인 → 비활성)
  - `GET /api/admin/permissions/users/:mbNo` → `{ user, groupIds, override, updatedAt, perms }`
  - `POST /api/admin/permissions/users/:mbNo` body `{ groupIds:number[], override:object, isSuper:boolean, updatedAt:string|null }` → `{ ok:true }`
  - `GET /api/admin/permissions/groups` → `{ groups: [{ id, name, kind, perms, members:[name], count, updatedAt }] }`
  - `POST /api/admin/permissions/groups` `{ name, perms }` → `{ id }`; `POST …/groups/:id` `{ name?, perms?, updatedAt }`; `DELETE …/groups/:id`
  - `POST /api/permissions/request` `{ menu, reason? }` → `{ ok:true, sentAt }`

- [ ] **Step 1: 실패하는 점검 추가** — 가짜 pool로: 자기 자신 저장 400 `Self`; 마지막 최고 관리자를 isSuper false로 400 `Last admin`; updatedAt 다르면 409 `Permission changed`; override에 accounts → 400 `invalid`; super·base 묶음 삭제 400, 연결 있는 묶음 삭제 409 `In use`; super 묶음 perms 저장 400; base 묶음 이름 변경 400; 저장 성공 시 `lk_perm_log` INSERT와 Slack 1건; 권한 요청 같은 사람·메뉴 두 번 → notify의 dedupeKey `perm-req:<mbNo>:<menu>:<KST 날짜>` 같음, menu `accounts`·모르는 키 400, reason 200자 넘으면 자름.
- [ ] **Step 2: 실패 확인** — `node scripts/checkPermission.js` FAIL
- [ ] **Step 3: 구현** — 저장은 트랜잭션: `SELECT … FOR UPDATE`로 대상 행 잠그고 updatedAt 비교(`UNIX_TIMESTAMP` 초 단위 문자열 비교), 연결 행 지우고 다시 넣기, `perm_override`·`perm_updated_at=NOW()`·isSuper면 `user_role`, 마지막 관리자 검사는 같은 트랜잭션에서 `COUNT(*) … user_role='admin' AND user_status='approved' FOR UPDATE`. 로그 summary 예: `이하이 권한: 묶음 인사·콘텐츠·디자인, 개별 +2 −1`. Slack `#hibye-관리`에 `🔐 <바꾼 사람>님이 <summary>`. 권한 요청 알림: audience accounts, category system, title `권한 요청 · <이름>`, body `<메뉴 이름> — <사유>`, href `/admin/accounts?open=<mbNo>`.
- [ ] **Step 4: 통과 확인** — `node scripts/checkPermission.js`, `node scripts/checkAuth.js` 통과
- [ ] **Step 5: Commit** — `feat: 계정·권한 관리 API와 권한 요청`

### Task 5: 화면 권한 기반 교체 (메뉴·페이지·권한 없음)

**Files:**
- Modify: `nodejs-server/src/controllers/userController.js`(auth 응답 user에 `perms` — requireAuth와 같은 계산), `hibye-web/src/lib/types.ts`(User에 `perms?: Perms`, 예전 4칸 삭제)
- Create: `hibye-web/src/lib/perms.ts`(+ `perms.test.ts`), `hibye-web/src/components/layout/NoPermission.tsx`
- Modify: `lib/adminNav.ts`(permsOf 삭제, `navFor(perms)`), `lib/adminPage.ts`(`requireMenuPage`), AppShell·Dashboard·admin layout, 위 grep 목록의 모든 페이지(requireAdminPage·canWorkDoc·canClientSecret·canManageHomepage·canApproveExpense 사용처), `lib/homepage.ts`·`lib/workDoc.ts`·`lib/work.ts`의 can* 삭제

**Interfaces:**
- Produces:
  - `perms.ts`: `type MenuKey`(Global Constraints 키), `type Perms = Partial<Record<MenuKey,'view'|'edit'>>`, `MENUS`(서버와 같은 key·label·group), `can(perms, key, level='view')`, `menuForPath(path) → MenuKey|null`(아래 주소표)
  - `adminPage.ts`: `requireMenuPage(key: MenuKey) → Promise<{ user, canEdit: boolean } | { denied: MenuKey }>`; 페이지는 denied면 `<NoPermission menu={key} />` 렌더
  - `NoPermission`(클라이언트): 시안 33·33-1 — 제목 '이 메뉴를 볼 권한이 없어요', 문구 `"<메뉴>"은 <묶음 이름들> 권한이 있어야 볼 수 있어요. 필요하면 관리자에게 권한을 요청해주세요.`(묶음 이름은 props `groups: string[]` — 서버가 `GET /api/permissions/groups-for/:menu`로 줌, 없으면 '관리자' 문구), 요청 사유 입력, 홈으로·권한 요청 보내기 → 보낸 뒤 초록 상자 '권한 요청을 보냈어요 · <시각>'
- 주소 → 키: `/work/expense`는 검사 없음, `/work/contracts`·`/work/viral` contracts, `/work/ledger` ledger, `/work/site-contracts` siteContracts, `/work/clients` clients, `/admin/homepage/inquiries` inquiries, `orders|products|customers` shop, `/admin/recruit` recruit, `notice|portfolio|faq` board, `popup|pages` popup, `/admin/{pending,members,leaves,balances,org}` 같은 이름, `/admin/site`·`/admin/blocked-ips` site, `/admin/work` workSettings, `/admin/accounts` accounts, `/admin/security` accounts(최고 관리자)

- [ ] **Step 1: 실패하는 테스트** — `perms.test.ts`: `can({ledger:'view'},'ledger','edit')` false; `menuForPath('/admin/homepage/products')` 'shop'; `menuForPath('/work/expense')` null; `navFor({inquiries:'view'})`의 웹사이트 묶음 항목이 문의 하나뿐; `navFor({})`에 직원·설정 묶음 없음; `navFor({accounts:'edit', …})` 설정 묶음에 '계정·권한' `/admin/accounts`(tabs 직원 계정·권한 묶음).
- [ ] **Step 2: 실패 확인** — PowerShell에서 `cd hibye-web; npx vitest run src/lib/perms.test.ts` FAIL
- [ ] **Step 3: 구현** — 위 Interfaces. 사이드바 배지도 해당 메뉴 보기일 때만. admin layout은 '관리 메뉴가 하나도 없으면 /' 대신 각 페이지가 판단(layout은 로그인만). 대시보드 '처리할 일'·관리자 카드는 메뉴 보기 기준(직원 현황 members, 이번 주 근태 leaves, 연차 표 balances). `GET /api/permissions/groups-for/:menu`(로그인, 그 메뉴를 보기 이상 주는 custom 묶음 이름 배열)는 이 Task에서 Task 4 라우터에 추가.
- [ ] **Step 4: 통과 확인** — `npx vitest run`, `npm run typecheck`, `npm run lint` 통과
- [ ] **Step 5: Commit** — `feat: 화면 메뉴·페이지를 메뉴 권한으로, 권한 없음·요청 화면`

### Task 6: 보기만인 메뉴에서 수정 버튼 숨기기

**Files:**
- Modify: 각 page가 `canEdit`을 컴포넌트로 넘기고 컴포넌트가 저장·삭제·상태 변경·추가 버튼과 입력 칸 잠금: 경비(승인 버튼 — 지금 canApprove 응답 그대로), 견적·계약서(목록 새로 만들기, 상세 저장·삭제·복사 → 보기면 읽기 전용 + 인쇄·목록만), 매출/매입, 계약 관리, 거래처(추가·수정·삭제·메모 저장·별표·첨부 올리기/삭제 — 비밀번호 보기·내려받기는 남김), 바이럴, 문의(상태·메모·삭제), 개인결제 3화면, 채용 4화면, 게시판 3화면, 팝업·안내 페이지, 가입 승인, 직원(상세 팝업 저장·상태), 근태 현황(대신 취소), 연차·휴가(일괄 조정), 조직, 사이트 설정 3화면(저장·연결 테스트·차단 추가/해제·로그인 보호 저장), 업무 설정 4화면

- [ ] **Step 1:** 화면마다 `canEdit` prop 추가, false면 해당 버튼 렌더 안 함/폼 `disabled` — 화면 하나 끝날 때마다 `npm run typecheck`
- [ ] **Step 2: 확인** — browser-automation으로 보기만 가진 가짜 계정(로컬 JWT, 개별 조정으로 inquiries·ledger·clients 'view')으로 3화면 캡처: 저장·삭제 버튼 없음, 서버 직접 POST 403
- [ ] **Step 3: Commit** — `feat: 보기 권한만 있는 메뉴는 읽기 전용`

### Task 7: 계정·권한 화면 (29·31·32·32-1)

**Files:**
- Create: `hibye-web/src/app/(member)/admin/accounts/page.tsx`, `…/accounts/groups/page.tsx`, `src/components/admin/accounts/{AccountList,PermissionPanel,GroupEditor,MenuToggles}.tsx`, `src/lib/accounts.ts`(+ test)
- Modify: `lib/adminNav.ts`(설정 묶음에 계정·권한, accounts edit일 때), `components/admin/MemberDialog.tsx`·`MembersTab.tsx`·`adminApi.ts`(권한 스위치·관리자 지정·changeRole/changePermission 삭제, "권한은 계정·권한에서 바꿔요" 링크)

**Interfaces:**
- Consumes: Task 4 API, Task 5 `MENUS`·`Perms`
- Produces: `accounts.ts` — `groupPerms(groups, ids) → Perms`(base 포함 합치기), `rowState(base: Perms, override, key) → { level, mark: 'add'|'remove'|null }`, `resultSummary(base, final) → { base:n, add:a, remove:b, total:m }`, `chipSummary(override, base) → { extra:n, removed:m }`

- [ ] **Step 1: 실패하는 테스트** — `accounts.test.ts`: 묶음 `{inquiries:'view'}` + override `{inquiries:'edit'}` → mark 'add'; override `{clients:'none'}`, 묶음 clients edit → mark 'remove'; resultSummary 시안 예(묶음 14 + 추가 2 − 1 = 15)를 만드는 입력으로 `{base:14, add:2, remove:1, total:15}`(고정 3개 포함해 셈).
- [ ] **Step 2: 실패 확인** — `npx vitest run src/lib/accounts.test.ts` FAIL
- [ ] **Step 3: 구현** — 시안 29(표·칩·'권한 정하는 방법' 안내 3줄 문구 그대로, 대기 행은 '승인' 버튼 = 기존 상태 API, `?open=<mbNo>`면 패널 열기 — `useOpenParam`), 31(오른쪽 패널: 묶음 칩 다중 선택, 최고 관리자 칩은 다른 칩과 함께 못 고름, 메뉴 그룹별 스위치 + 보기/수정 분할 버튼, +추가함 초록·−뺌 빨강 행, 기본값으로 되돌리기, 결과 요약 상자 '근태·경비·일정은 "내 것"만 볼 수 있어요(직원 기본). 바꾸면 그 즉시 반영되고, 누가 언제 무엇을 바꿨는지 기록이 남아요.', 닫기 전 변경 확인, 409면 다시 불러오기 안내), 32(왼쪽 목록 '15명 · 자동 지급'·'1명 · 고정', 오른쪽 스위치, 이 묶음을 쓰는 계정, 이름 바꾸기·저장, 아래 노란 안내 '최고 관리자 묶음은 고칠 수 없고, 최고 관리자는 최소 1명 있어야 해요. 계정·권한 메뉴는 최고 관리자만 줄 수 있어요.'), 32-1(시작 전에 피그마 613:116314 스크린샷 확인 후 같은 모양 — 새 묶음 이름 + 메뉴). 위 탭은 '직원 계정'·'권한 묶음' 2개(변경 기록은 기능 36). 색은 토큰만.
- [ ] **Step 4: 확인** — `npx vitest run`, typecheck, lint, browser-automation 캡처 29·31·32를 시안과 나란히 비교
- [ ] **Step 5: Commit** — `feat: 계정·권한 화면(직원 계정·권한 편집·권한 묶음)`

### Task 8: 마무리 점검

- [ ] **Step 1:** nodejs-server 점검 전체(CLAUDE.md 목록 + checkPermission) 실행 → 모두 통과
- [ ] **Step 2:** hibye-web `npm test`(PowerShell)·typecheck·lint, dev 끄고 `npm run build` 통과 후 dev 다시
- [ ] **Step 3:** `grep -rn "homepage_access\|work_doc_access\|expense_approver\|client_secret_access\|requireHomepage\|requireWorkDoc\|requireClientSecret" nodejs-server/src hibye-web/src` → 마이그레이션 주석·관리 API 명시 칸 외 없음
- [ ] **Step 4:** 서버 실행 스크립트 `~/migrate-permission.sh`(앱 DB 계정 + 임시 600 설정 파일, 실행 전 `lk_user` 백업, 실행 후 묶음 수·override 있는 사람 수 출력 — 이름·이메일 출력 없음) 작성, 로컬 CLAUDE.md에 '계정·권한' 절 추가(커밋 안 함)
- [ ] **Step 5: Commit** — `chore: 계정·권한 마무리 점검`
