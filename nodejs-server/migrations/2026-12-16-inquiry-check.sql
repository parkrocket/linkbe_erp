-- 무료 점검 결과로 상담 신청(12-16, 시안 15-3 문의 상세 · 무료 진단 v2 결과 패널) — 코드 배포 전에 실행(새 문의 저장이 이 칸을 씀)
-- kind 'check': linkbe.kr 무료 점검 결과 화면의 'AI 운영 상담 신청' 등. check_json = 점검 결과 요약(서버가 검사·정리한 JSON, 16KB 이하)
-- 되돌리기: ALTER TABLE hp_inquiry DROP COLUMN check_json;
ALTER TABLE hp_inquiry ADD COLUMN check_json TEXT NULL AFTER body;
