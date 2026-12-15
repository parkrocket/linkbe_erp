# 변경 기록 설계 (2026-12-15)

피그마 Page 2_최종 '관리자PC_36_변경_기록'(613:118090) — 계정·권한 메뉴의 세 번째 탭.

## 의도
- 누가 언제 무엇을 바꿨는지(권한·비밀번호 열람·연차·로그인 보안) 최고 관리자가 한 화면에서 본다. 기록은 지우지 않는다.

## 결정
- 방식(내 판단): 이미 쌓이는 기록 표 3개(`lk_perm_log`·`wk_credential_log`·`lk_balance_log`)를 서버에서 합쳐 보여 줌 + 로그인 보안 사건만 새 표 `lk_security_log`. 오늘 이전 기록도 바로 보임.
- 접속 위치(사용자 결정): **앞으로 생기는 기록부터 'IP · 브라우저'**(예 `203.0.113.5 · Chrome / Windows`), 지난 기록은 '—'. 도시는 안 함(지역 데이터 없음).
- 시안 '근태 승인' → 우리 근태는 승인 없이 확정이라 '근태 신청·취소'. 시안 '보관 1년' 문구 → '기록은 지우지 않아요'(자동 삭제 없음).
- '접속 기록' 탭은 시안이 없어 이번엔 안 함.

## 저장 (마이그레이션 `2026-12-15-audit-log.sql` — 코드 배포 전 필수: 기록 쓰기가 새 칸을 씀)
- `lk_perm_log`·`wk_credential_log`·`lk_balance_log`에 `ip VARCHAR(45) NULL`, `ua VARCHAR(60) NULL`(브라우저 / OS 요약 — `deviceName`).
- `lk_security_log`: id, cp_id NULL(NULL = 회사 공통), mb_no NULL, kind ENUM('ip_block','2fa_lock'), summary VARCHAR(300), ip, ua, created_at.

## 서버
- `utils/requestContext.js` — `AsyncLocalStorage`로 요청마다 `{ ip, ua }`(index.js 미들웨어). 기록 쓰는 함수(`log`·`CredentialLog.insert`·`BalanceLog.insert`·보안 기록)가 거기서 읽어 넣음 → 호출부는 그대로. 크론은 컨텍스트 없음 → NULL.
- 보안 기록: 로그인 실패 반복으로 IP 자동 차단(`loginProtect.onFail`), 2단계 인증 5번 틀림 잠금(`twoFactor.verify`).
- `GET /api/admin/audit?kind=&actor=&days=`(requireAdmin, no-store, 회사 범위 + 보안 기록은 cp_id NULL도) → `{ items: [{ at, actor, kind, text, where }] }`, 최신순 300건까지(`truncated` 표시).
  - kind: `perm`(권한 변경)·`group`(권한 묶음)·`secret`(비밀번호 열람 — view·copy·download·key)·`client`(접속정보 수정 — create·update·delete)·`balance`(연차 조정)·`leave`(근태 신청·취소)·`grant`(연차 자동)·`security`(로그인 보안). days: 7·30·90·365(기본 30).
  - 내용: 권한 = 기록 요약 그대로, 접속정보 = `거래처 업체명 · 항목 이름(또는 메모·첨부) 열람/복사/내려받기/추가/수정/삭제`, 연차 = `대상 이름 · 메모 (연차 a→b, 휴가 c→d)`, 자동 부여는 누가 '시스템'.
  - 누가 필터: 그 직원이 한 일(actor).
- 점검 `scripts/checkAudit.js`(가짜 pool): 컨텍스트 ip·ua가 세 기록에 들어감, 크론(컨텍스트 없음) NULL, 종류·기간·사람 필터 SQL, 회사 범위, 문구 만들기, 보안 기록 2곳.

## 화면
- `/admin/accounts/log`(계정·권한 탭 3번째 '변경 기록', 최고 관리자만): 제목 아래 설명 '누가 언제 무엇을 바꿨는지 모든 기록을 남겨요. 기록은 지울 수 없어요.', 필터(전체 종류 / 전체 직원 / 기간 select), 표(일시 MM/DD HH:mm · 누가 · 종류 배지 · 내용 · 접속 위치), 아래 문구 '비밀번호 열람 · 권한 변경 · 로그인 실패 반복은 최고 관리자에게 알림이 가요. 기록은 지우지 않아요.' 300건 넘으면 '기간을 좁혀 주세요'.
