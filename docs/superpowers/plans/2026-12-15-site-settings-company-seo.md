# 사이트 설정 1(회사 정보·검색 노출) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 회사 정보·페이지별 검색 문구를 사내 관리에서 저장하고 linkbe.kr이 읽어 쓴다.

**Architecture:** `hp_site_setting`(키·JSON) + `siteSettingModel.js`·`siteSettingValidation.js`, 관리 API `/api/admin/site-settings`(requireAdmin), 공개 API `/api/public/homepage/site`. hibye-web `/admin/site`, linkbe-web `lib/site.ts`.

**Spec:** `docs/superpowers/specs/2026-12-15-site-settings-company-seo-design.md`

## Global Constraints
- 회사 정보 키 10개(name, ceo, bizNo, mailOrderNo, address, tel, fax, email, hours, privacyOfficer) 각 ≤200자. SEO 페이지 키 main·about·portfolio·notice·faq·contact·location·recruit·pay·talent, title ≤60, description ≤150, imageFileId = hp_file public 파일 id 또는 null.
- 못 읽거나 빈 값이면 linkbe.kr은 지금 코드 값. linkbe-web은 커밋 안 된 다른 작업 파일(estimate·InquiryForm·main-new 등) 손대지 않음.

## Review Focus
- 설정 API 장애 → linkbe.kr 푸터가 지금 값으로 보임 — Task 3.
- 다른 사람이 올린 비공개 파일 id를 공유 이미지로 → 400 — Task 1.
- 관리자 아닌 홈페이지 권한자 → 403 — Task 1.

### Task 1: 서버(표·모델·검증·관리/공개 API·점검)
Files: Create `migrations/2026-12-15-site-setting.sql`, `src/models/siteSettingModel.js`, `src/utils/siteSettingValidation.js`, `src/controllers/siteSettingController.js`, `scripts/checkSiteSetting.js`; Modify `src/index.js`(관리 `/api/admin/site-settings` requireAdmin, 공개는 publicHomepage 라우트 `/site`), `scripts/checkAuth.js`.
- [ ] 점검 먼저 → 실패 → 구현 → 통과 → 커밋 `feat: 사이트 설정(회사 정보·검색 노출) API`

### Task 2: hibye-web 화면
Files: Create `src/app/(member)/admin/site/page.tsx`, `src/components/admin/site/SiteSettingsPage.tsx`, `src/lib/siteSettings.ts`(+test: 글자 수·SEO 페이지 목록·빈 값 정리); Modify `lib/adminNav.ts`(사이트 설정 tabs).
- [ ] 테스트 → 구현 → typecheck·lint·test → 커밋 `feat: 사이트 설정 회사 정보·검색 노출 화면`

### Task 3: linkbe-web 반영
Files: Create `src/lib/site.ts`; Modify `components/layout/Shell.tsx`(metadata → generateMetadata + Footer에 회사 정보), `components/layout/Footer.tsx`(props), `app/(sub)/location/page.tsx`, `app/(main)/page.tsx`(전화), SEO 대상 화면들(about·portfolio·notice·faq·contact·recruit·pay·talent·location)의 metadata → generateMetadata.
- [ ] 구현 → tsc·lint·build → 내 파일만 커밋 `feat: 회사 정보·검색 문구를 사이트 설정에서 읽기`
