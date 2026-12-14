# 상단 통합 검색 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 상단 바 검색 칸에서 문의·견적·결제·고객·거래처·직원을 권한별로 한 번에 찾고 눌러서 이동한다.

**Architecture:** 서버 `GET /api/search?q=`(모델 `searchModel.js`가 묶음별 LIKE 조회, 컨트롤러가 권한으로 묶음 선택) → 화면 `GlobalSearch`(TopBar 안, 디바운스·키보드) → 문의·결제 관리 화면은 `?open=<id>`로 상세 열기.

**Tech Stack:** Express + mysql2 pool, Next.js 16(client component), Tailwind 4 토큰.

**Spec:** `docs/superpowers/specs/2026-12-14-global-search-design.md`

## Global Constraints
- 검색어 trim 후 2~50자, 아니면 400 `Invalid query`. LIKE 이스케이프 `% _ \`.
- 묶음마다 최대 5건 + 전체 건수. 응답 `Cache-Control: no-store`.
- 권한: 문의·결제·고객 = `req.userRole==='admin' || req.userHomepage`, 견적 = `req.workDoc`, 거래처 = `req.clientSecret`, 직원 = `req.userRole==='admin'`. 권한 없는 묶음은 조회하지 않고 응답에도 없음.
- `wk_contract`·`wk_client`·`lk_user`는 `cp_id = req.userCpId` 범위.
- 응답 항목에 연락처·이메일(직원 제외 — 직원도 이메일 미노출)·생년월일·비밀번호·메모 없음.
- 한국어 주석, 들여쓰기 4칸, 작은따옴표.

## Review Focus
- 검색어에 `%`·`_`만 넣음 → 전체가 걸리지 않아야 함(이스케이프) — Task 1 점검.
- 권한 없는 직원의 응답에 그 묶음 키 자체가 없어야 함 — Task 1 점검.
- 빠르게 타이핑 → 늦게 온 이전 응답이 최신 결과를 덮지 않아야 함 — Task 2(요청 번호로 무시).
- 검색 중 다른 화면으로 이동 → 목록이 닫혀야 함 — Task 2(경로 바뀌면 닫기).
- `?open=`에 없는 id → 상세 팝업이 오류 안내만 하고 목록은 정상 — Task 3.

---

### Task 1: 서버 검색 API

**Files:**
- Create: `nodejs-server/src/models/searchModel.js`, `nodejs-server/src/controllers/searchController.js`, `nodejs-server/scripts/checkSearch.js`
- Modify: `nodejs-server/src/index.js` (`app.get('/api/search', …)` — `/api/holidays` 옆, requireAuth 뒤)

**Interfaces:**
- Produces: `GET /api/search?q=` → `200 { groups: Group[] }`, `Group = { key: 'inquiries'|'contracts'|'orders'|'members'|'clients'|'staff', label: string, total: number, items: { id: number, title: string, sub: string, badge?: string, href: string }[] }` (권한·순서: 문의, 견적·계약서, 결제, 고객, 거래처, 직원)
- 모델: `Search.inquiries(like)`, `Search.contracts(cpId, like)`, `Search.orders(like)`, `Search.members(like)`, `Search.clients(cpId, like)`, `Search.staff(cpId, like)` → 각각 `{ rows, total }`; `Search.likeOf(q)` → `%이스케이프된 q%`

- [ ] **Step 1:** `checkSearch.js` — 가짜 pool(`require.cache` 교체)로: q 1자·51자 → 400; `likeOf('50%_a')` === `'%50\\%\\_a%'`; 홈페이지 권한만 있는 직원 → 응답 groups 키가 `inquiries,orders,members`뿐; 관리자 → 6묶음; 거래처 쿼리 SQL에 `cp_id = ?`, 파라미터 첫 값이 cpId; 응답 JSON 문자열에 `phone`·`email`·`birth`·`secret`·`memo` 없음; 헤더 no-store.
- [ ] **Step 2:** `node scripts/checkSearch.js` → 실패 확인.
- [ ] **Step 3:** 모델·컨트롤러 구현. 묶음별 SELECT(필요 칸만) `… LIKE ? ORDER BY id DESC LIMIT 5` + `COUNT(*)`. 제목·부가 정보: 문의 `회사 / 이름`·`MM-DD · 종류`, 견적 `업체명 · 프로젝트명`·`문서번호`, 결제 `상품명`·`결제번호 · 결제자 · 금액`, 고객 `이름`·`아이디`, 거래처 `업체명`·`구분`, 직원 `이름`·`부서 · 상태`(dept는 `lk_department` LEFT JOIN — 문자 칸 비교 아님). 배지: 상태 라벨(한국어).
- [ ] **Step 4:** 점검 통과 + 기존 `checkAuth.js`(무인증 401에 `/api/search` 포함되는지 확인) 통과.
- [ ] **Step 5:** 커밋 `feat: 통합 검색 API`.

### Task 2: 상단 검색 칸

**Files:**
- Create: `hibye-web/src/components/layout/GlobalSearch.tsx`, `hibye-web/src/lib/search.ts`(+ `search.test.ts`)
- Modify: `hibye-web/src/components/layout/ShellParts.tsx` (TopBar 왼쪽에 `<GlobalSearch />`, 모바일 돋보기)

**Interfaces:**
- Consumes: Task 1 응답 타입.
- Produces: `lib/search.ts` — `type SearchGroup`, `flatItems(groups): SearchItem[]`(키보드 이동 순서), `canSearch(q): boolean`(trim 2~50).

- [ ] **Step 1:** `search.test.ts` — `canSearch(' a ')===false`, `canSearch('ab')===true`, 51자 false; `flatItems` 가 묶음 순서대로 펼침.
- [ ] **Step 2:** `npm test` 실패 확인 → 구현 → 통과.
- [ ] **Step 3:** `GlobalSearch` — 입력 300ms 디바운스, 요청 번호로 늦은 응답 버림, 펼침 목록(묶음 제목·건수, 항목 제목·부가·배지, 아래 "↵ 열기 · ↑↓ 이동 · esc 닫기 / 검색 결과 N건", 0건이면 `'q' 검색 결과가 없어요`), ↑↓·Enter(router.push)·Esc, 바깥 클릭·경로 변경 시 닫기, `role="combobox"`/`listbox`/`option`·`aria-activedescendant`. `usePathname` 쓰므로 TopBar에서 `<Suspense>`로 감쌈.
- [ ] **Step 4:** typecheck·lint·test(PowerShell) 통과, 로컬 화면 확인.
- [ ] **Step 5:** 커밋 `feat: 상단 통합 검색 칸`.

### Task 3: 문의·결제 `?open=<id>`

**Files:**
- Modify: `hibye-web/src/components/admin/homepage/InquiriesPanel.tsx`, `OrdersPanel.tsx`

- [ ] **Step 1:** `useSearchParams().get('open')`가 양의 정수면 처음 `opened` 상태로(없는 id면 기존 상세 팝업이 오류 안내). 닫으면 `router.replace(pathname)`으로 주소에서 뺌.
- [ ] **Step 2:** typecheck·lint, 로컬에서 검색 → 문의 항목 클릭 → 상세 열림 확인.
- [ ] **Step 3:** 커밋 `feat: 문의·결제 화면 ?open=으로 상세 열기`.
