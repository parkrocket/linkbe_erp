# 2단계 인증 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 최고 관리자·켠 직원은 비밀번호 다음에 Slack DM 6자리 번호로 확인해야 로그인되게 한다(시안 41).

**Architecture:** 로그인 성공 직전에 `utils/twoFactor.js`가 대상·믿는 기기를 판단 → 챌린지(DB, 번호는 해시)와 Slack DM → 화면이 `/users/login/verify`로 번호 확인 후 쿠키. 계정·권한 API·화면에 사용 여부.

**Tech Stack:** Express + mysql2, Slack WebClient(slackDm), Next.js 16, vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-two-factor-design.md`

## Global Constraints
- 번호 6자리 `crypto.randomInt(0, 1000000)`(앞자리 0 채움), 유효 180초, 틀림 5번 → 계정 잠금(기존 `Too many attempts`, 10분), 다시 받기 30초 간격·최대 5번, 믿는 기기 30일.
- 번호 원문은 Slack DM에만 — DB(sha256(challenge+code))·응답·로그에 없음. 비교는 `timingSafeEqual`.
- 최고 관리자(`user_role admin`)는 항상 대상, 그 밖은 `lk_user.two_factor = 1`만.
- 오류 사유 문자열: `Two factor unavailable`, `Invalid code`, `Code expired`, `Too soon`, `Too many resends`.
- 응답 형식은 로그인 기존 형식(200 + loginSuccess:false).
- 한국어 주석·커밋, 들여쓰기 4칸, 공개 저장소(개인정보·비밀값 금지).

## Review Focus
- 챌린지를 끝까지 안 풀고 다른 브라우저에서 같은 계정 비밀번호 로그인 반복 → 새 챌린지마다 DM(같은 계정 미완료 챌린지는 이전 것 삭제). (Task 2 테스트 '새 챌린지는 이전 것 지움')
- 틀린 번호를 챌린지마다 4번씩 → 다시 로그인해 새 챌린지로 계속 시도: 계정 단위 실패 카운터(`loginfail:acct`)에 매번 1씩 더함 → 기존 10회 잠금. (Task 2 테스트)
- verify 요청에 다른 사람의 챌린지 id를 넣어도 번호를 모르면 실패, id 형식 틀림 → Code expired. (Task 2)
- 믿는 기기 쿠키를 복사해도 그 계정의 기기 기록(mb_no+device_id)이 있어야 함. (Task 2)
- 비밀번호 변경 뒤 믿는 기기 무효. (Task 2)

---

### Task 1: 마이그레이션 + 2단계 핵심(`utils/twoFactor.js`)
**Files:** Create `nodejs-server/migrations/2026-12-15-two-factor.sql`, `nodejs-server/src/utils/twoFactor.js`, `nodejs-server/scripts/checkTwoFactor.js`
**Produces:** `required(user) → boolean`, `isTrusted(req, user) → Promise<boolean>`, `start(user, remember) → Promise<{ ok:true, challenge } | { ok:false }>`, `verify({ challenge, code }) → Promise<{ ok:true, user, remember } | { ok:false, error, left? }>`, `resend(challenge) → Promise<{ ok:true } | { ok:false, error }>`, `trust(req, mbNo) → Promise<void>`, `hashCode(challenge, code)`.
- [ ] 점검 먼저(가짜 pool·slackDm): required(admin)=true, required({two_factor:1})=true, 그 밖 false; start → DM 1건(6자리 포함), INSERT 파라미터에 번호 원문 없음, 이전 챌린지 DELETE; verify 맞음 → ok+DELETE, 틀림 → left 4..1, 5번째 → 챌린지 삭제·`loginfail:acct` 한도 채움·Slack #hibye-관리 1건; 만료 → Code expired; 형식 틀린 id → Code expired; resend 30초 안 Too soon, 6번째 Too many resends; isTrusted: trusted_until 미래 + (trusted_until−30일) ≥ pw_changed → true, 비밀번호 변경 뒤 false, 쿠키 없으면 false; DM 실패 → start ok:false.
- [ ] 실패 확인 → 구현 → 통과 → 커밋 `feat: 2단계 인증 핵심(Slack DM 번호·믿는 기기)`

### Task 2: 로그인 흐름에 연결
**Files:** Modify `src/controllers/userController.js`(login 분기, verify, resend), `src/routes/user.js`, `src/middlewares/requireAuth.js`(PUBLIC_PATHS), `scripts/checkLoginStatus.js`, `scripts/checkAuth.js`, `scripts/checkTwoFactor.js`
- [ ] 점검: 대상 아님 → 지금처럼 쿠키; 대상·믿지 않는 기기 → 쿠키 없음·`twoFactor:true`·challenge; Slack 실패 → `Two factor unavailable`; verify 성공 → 쿠키(remember 그대로)·trustDevice면 trust 호출; checkAuth에 verify·resend 공개 확인.
- [ ] 구현 → 통과 → 커밋 `feat: 로그인에 2단계 인증 연결`

### Task 3: 계정·권한에 2단계 사용 여부
**Files:** Modify `src/models/permissionModel.js`(two_factor 읽기·저장), `src/controllers/permissionController.js`(twoFactor 검사·요약), `scripts/checkPermission.js`, `hibye-web/src/lib/accounts.ts`(Account 타입), `components/admin/accounts/AccountList.tsx`(칸), `PermissionPanel.tsx`(스위치)
- [ ] 점검: twoFactor boolean 아니면 400, 저장 SQL에 two_factor, 요약에 '2단계 인증 켬'.
- [ ] 구현 → typecheck·lint → 커밋 `feat: 계정·권한에 2단계 인증 사용 여부`

### Task 4: 로그인 화면 2단계
**Files:** Create `hibye-web/src/app/(public)/login/TwoFactorStep.tsx`, `hibye-web/src/lib/twoFactor.ts`(+ test: `fillDigits(prev, index, input) → string[]`, `mmss(sec)`), Modify `LoginForm.tsx`, `lib/authMessages.ts`
- [ ] 테스트 먼저: 붙여넣기 '482913' → 6칸, 숫자 아닌 글자 무시, mmss(167)='02:47'.
- [ ] 구현(시안 41 문구) → 브라우저 캡처로 확인(2단계 대상 계정은 로컬에서 실제 Slack DM이 가므로 화면만 확인 — 사용자 계정으로 실제 확인은 배포 후 사용자) → 커밋 `feat: 로그인 화면 2단계 인증`

### Task 5: 마무리
- [ ] 서버 점검 전체·checkAuth(로컬, 마이그레이션 뒤), hibye-web test·typecheck·lint·build
- [ ] 로컬 CLAUDE.md '2단계 인증' 줄(커밋 안 함)
