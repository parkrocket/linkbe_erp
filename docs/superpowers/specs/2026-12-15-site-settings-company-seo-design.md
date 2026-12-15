# 사이트 설정 1 — 회사 정보·검색 노출 설계 (2026-12-15)

## 의도
linkbe.kr의 회사 정보(푸터·오시는 길 등)와 페이지별 검색 제목·설명·공유 이미지를 코드 수정·배포 없이 사내 관리에서 바꾼다. 피그마 '관리자PC_34'. 사이트 설정 8개 탭 중 첫 작업(사용자 합의 순서: 회사 정보·검색 노출 → 보안 로그인 보호 → 연동 상태 → 나머지).

## 목표 / 하지 않을 것 / 실패
- 목표: 회사 정보 10칸 저장 → linkbe.kr 푸터·오시는 길·첫 화면 고객센터 전화에 반영. 페이지별(메인·회사 소개·포트폴리오·공지·FAQ·문의·오시는 길·채용·개인결제·인재상) 검색 제목(60자)·설명(150자)·공유 이미지 → 해당 화면 메타데이터에 반영, 구글식 미리보기.
- 하지 않음: 다른 탭(팝업·약관·회사 소개는 기존 '웹사이트' 화면 링크만 — 이번엔 탭도 안 만듦), 견적 요청 화면 메타(그 파일은 linkbe-web에 커밋 안 된 다른 작업이 있어 손대지 않음), 클라이언트 화면 문구 속 전화번호(문의 오류 문구·FAQ·오류 화면 — 그대로).
- 실패: 설정을 못 읽을 때 linkbe.kr이 빈 회사 정보·빈 제목으로 보이는 것, 관리자 아닌 직원이 바꾸는 것, 외부 이미지 주소로 공유 이미지가 바뀌는 것.

## 방법
1. **설정 표 하나 + 공개 읽기 API(선택)**: `hp_site_setting`(키·JSON 값), 관리 API로 저장, 공개 API로 linkbe.kr이 읽음(기존 공개 API처럼 60초 캐시). 비어 있거나 못 읽으면 linkbe.kr은 지금 코드의 값을 그대로 씀.
2. 환경변수·코드 상수로 관리: 바꿀 때마다 배포 → 목적과 반대.

## 데이터 (마이그레이션 `nodejs-server/migrations/2026-12-15-site-setting.sql`, 사용자 실행·코드 배포 전)
- `hp_site_setting`: skey VARCHAR(50) PK, value TEXT(JSON), updated_at, updated_by VARCHAR(100). 회사 구분 없음(홈페이지 데이터).
- 키 `company`: { name, ceo, bizNo, mailOrderNo, address, tel, fax, email, hours, privacyOfficer } — 각 200자 이내 문자열.
- 키 `seo`: { [page]: { title ≤60, description ≤150, imageFileId|null } }, page ∈ main·about·portfolio·notice·faq·contact·location·recruit·pay·talent. 빈 칸은 "지금 문구 그대로".

## API
- 관리 `GET/POST /api/admin/site-settings`(requireAdmin, no-store): 저장 시 서버 검증(길이·페이지 키·이미지 id는 hp_file의 public 파일만), `#hibye-관리`에 "누가 사이트 설정(회사 정보/검색 노출)을 바꿨어요" 기록.
- 공개 `GET /api/public/homepage/site` → { company, seo: { [page]: { title, description, imageUrl } } } (빈 값은 빼고).

## 화면
- hibye-web 사이드바 '사이트 설정' 탭: 회사 정보·검색 노출 `/admin/site`(새) · 보안 `/admin/blocked-ips`. 관리자만(requireAdminPage).
- 시안 34: 왼쪽 회사 정보 카드(2칸 줄), 오른쪽 검색 노출 카드(페이지 고르기·제목·설명·글자 수·공유 이미지 업로드) + 검색 결과 미리보기 카드, 위 '변경 사항 저장'. 회사 정보가 비어 있으면 지금 linkbe.kr 값을 미리 채워 보여 줌(저장 전엔 DB 그대로).
- linkbe-web: `lib/site.ts` getSite()(실패 시 null) + 기본값(지금 코드 값). Footer·오시는 길·첫 화면 전화는 설정 값 사용, 공용 레이아웃·각 화면 메타데이터는 `generateMetadata`로 설정 제목·설명·이미지를 덮어씀(없으면 지금 값).

## 빌더에게 맡김
- 점검 `scripts/checkSiteSetting.js`(가짜 pool): 관리자만, 검증, 이미지 id 확인, 공개 응답에 빈 값·updated_by 없음.
