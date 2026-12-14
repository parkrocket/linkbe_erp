# 채용(공고·지원 접수·지원자 관리) — 설계 (2026-12-15)

## 의도
링크비가 직접 채용공고를 linkbe.kr에 올리고, 지원서(이력서 등)를 웹에서 받아, 사내 관리에서 공고별 지원자를 단계(서류 검토 → 면접 → 과제 → 합격/불합격)로 관리한다. 지금은 채용 글을 공지사항에 올리고 지원은 1:1 문의로 받고 있어 흩어져 있음. 피그마 '관리자PC_45·45-1·45-2·45-3'.

## 목표 / 하지 않을 것 / 실패
- 목표: 공고 작성·임시 저장·게시·마감·다시 열기·순서·복사, 마감일 자동 마감, linkbe.kr 채용 목록·상세·지원 폼, 지원자 단계 칸(끌어 옮기기 + 키보드·휴대폰용 단계 바꾸기), 지원 서류 내려받기, 지원자 메모·삭제, 새 지원 알림(Slack·웹), 사이드바 '채용' 배지(서류 검토 대기 수).
- 하지 않음(나중): 결과 안내 메일 초안·발송, 공고별 '지원 알림 메일' 발송(메일 설정 SMTP 전까지 칸만 저장), 자동 삭제(사용자 결정 — 보관하고 필요하면 직접 삭제), 통합 검색에 지원자 추가.
- 실패로 보는 것: 지원 서류가 공개 주소로 열리는 것, 권한 없는 직원이 지원자를 보는 것, 스팸 지원 대량 저장, 지원 저장 실패 시 파일만 남는 것.

## 방법 (사용자가 1번 선택)
1. **문의 기능과 같은 구조(선택)**: 새 테이블(공고·지원자) + 첨부는 기존 `hp_file`(owner_type 'applicant', 비공개), 공개 API는 문의와 같은 스팸 방지·파일 검사, 관리 API는 `requireHomepage`.
2. 문의에 '채용 지원' 종류 추가: 공고별 묶음·단계·공고별 제출 서류를 시안대로 만들기 어려움 → 탈락.
3. 외부 폼: 시안과 맞지 않음 → 탈락.

## 데이터 (마이그레이션 `nodejs-server/migrations/2026-12-15-recruit.sql` — 사용자가 운영 DB에 실행, 코드 배포 전. 정렬 규칙 utf8mb4_general_ci)
- `hp_job`: id, title(200), job_group(20: 개발·디자인·기획·마케팅·경영지원·기타), career(50, 예 '경력 3년 이상'), employment_type(20: 정규직·계약직·인턴·프리랜서), duties·requirements·preferred·conditions(TEXT, 글자 그대로 — HTML 아님), period_type('deadline'|'always'), deadline(DATE NULL), auto_close(TINYINT 1), stages(200, 쉼표 목록 — 공고에 보여 줄 전형 순서, 예 '서류,실무 면접,과제,최종 면접,처우 협의'), want_portfolio·want_intro(TINYINT — 이력서는 항상 필수), notify_email(150, 지금은 저장만), status('draft'|'open'|'closed'), sort_order(INT), published_at(DATETIME NULL), created_at, updated_at.
- `hp_applicant`: id, job_id, name(50), email(150), phone(30), career_note(200, 경력 요약), intro(TEXT NULL, 자기소개), portfolio_url(300 NULL — http(s)만), stage('review'|'interview'|'task'|'pass'|'fail', 기본 review), admin_memo(TEXT NULL), ip(45), created_at, stage_changed_at.
- 첨부: `hp_file`(owner_type 'applicant', visibility 'private', 문의와 같은 확장자·10MB·파일 머리 검사). 지원 1건에 최대 3개(이력서 1 필수 + 포트폴리오 파일 등).
- 보관: 자동 삭제 없음. 지원자 삭제 시 파일도 삭제. 개인정보처리방침·지원 동의 문구에 "채용 절차 종료 또는 회사가 삭제할 때까지 보관"(초안은 구현 때 제공, 방침 수정은 관리 화면 '안내 페이지'에서 사용자가).

## 공개 API (`/api/public/homepage/jobs*`, 로그인 없음)
- `GET /jobs` → 모집 중(status open, 마감일 지난 것 제외) 공고 목록(sort_order, published_at 순), 목록용 칸만.
- `GET /jobs/:id` → 모집 중 공고 상세(내용·전형·제출 서류 여부). 그 외 404.
- `POST /jobs/:id/apply`(multipart, 필드 name·email·phone·careerNote·intro·portfolioUrl·agree·website·startedAt, 파일 resume(1)·files(최대 2)) → 문의와 같은 스팸 처리(숨김 칸·3초·IP 10분 5회 → 조용히 성공 응답), 검증 실패 400, 모집 중 아닌 공고 404. 저장은 트랜잭션(지원자+파일), 실패 시 써 둔 파일 정리.

## 관리 API (`/api/admin/recruit/*`, `requireHomepage` = 관리자 또는 홈페이지 권한)
- 공고: 목록(상태별 건수·지원자 수·새 지원(review) 수), 상세, 저장(임시 저장/게시 — 게시 때 published_at), 상태 바꾸기(여러 개: 마감·다시 열기), 순서 저장, 삭제(지원자 있으면 409 `Has applicants`).
- 지원자: 공고별 목록(단계별), 상세(연락처·서류 목록), 단계 바꾸기(화면 단계(from)와 DB가 다르면 409 `Stage changed`), 메모 저장, 삭제(파일 포함), 서류 내려받기(Content-Disposition attachment, nosniff, no-store).
- 요약: `GET /summary` → 서류 검토 대기 수(사이드바 배지).

## 알림
- 새 지원: Slack `#hibye-관리`(공고 제목·이름만 — 연락처 없음) + 웹 알림(audience homepage, 새 category `recruit` '채용', href `/admin/recruit/applicants?job=<id>`).
- 마감일 자동 마감: 매일 00:10 KST 크론(운영만) — deadline < 오늘(KST)이고 auto_close인 open 공고 → closed. 공개 목록은 크론 전이라도 마감일 지난 공고를 빼고 보여 줌.

## 화면
- 사내 관리(hibye-web, 사이드바 '웹사이트 › 채용', 탭: 채용공고 `/admin/recruit` · 지원자 관리 `/admin/recruit/applicants`):
  - 채용공고 목록(시안 45-2): 상태 탭(전체·모집중·마감·임시저장 + 건수), 직군 필터, 표(끌어 순서 바꾸기 손잡이, 공고·직군·경력·고용형태, 모집 기간·D-n, 지원자 수·새 n, 상태, 게시일, '지원자 보기'/'이어서 쓰기', ⋯ 메뉴: 수정·복사해서 새 공고·웹사이트에서 보기·마감하기/다시 열기·삭제), 선택한 공고 마감·다시 열기·삭제.
  - 공고 등록·수정(시안 45-1) `/admin/recruit/new`, `/admin/recruit/<id>`: 왼쪽 기본 정보·공고 내용, 오른쪽 모집 기간(마감일 지정/상시)·자동 마감·전형 칩·제출 서류 스위치·지원 알림 메일, 위쪽 미리보기(linkbe.kr 상세 새 창 — 게시된 공고만)·임시 저장·공고 게시.
  - 지원자 관리(시안 45): 공고 고르기, 5단계 칸(서류 검토·면접·과제·합격·불합격, 건수), 카드(이름·경력 요약·'이력서'·받은 날), 끌어서 옮기기 + 카드 메뉴 '단계 바꾸기', 카드 누르면 오른쪽 패널(연락처·자기소개·포트폴리오·서류 내려받기·메모·삭제).
- linkbe.kr(linkbe-web, 비공개 저장소): `/recruit` 목록(모집 중 공고 카드, 없으면 지금의 안내), `/recruit/<id>` 상세(이런 일을 해요·이런 분을 찾아요·이런 분이면 더 좋아요·근무 조건·전형·마감일) + 지원 폼(이름·이메일·연락처·경력 요약·이력서(필수)·포트폴리오(파일/주소, 공고 설정 시)·자기소개(설정 시)·개인정보 수집·이용 동의(필수) — 문의 폼과 같은 스팸 방지).

## 빌더에게 맡김(제 판단)
- 직군·고용 형태·단계 라벨은 서버·화면 같은 목록(한 곳씩).
- 끌어 옮기기는 HTML 기본 drag & drop(새 라이브러리 없음), 순서 바꾸기도 같은 방식 + 위/아래 버튼.
- 점검 `scripts/checkRecruit.js`(가짜 pool): 공개 목록 마감 제외, 지원 검증·스팸·모집 중 아닌 공고 404, 권한, 단계 409, 공고 삭제 409, 파일 비공개.
