-- 인재풀(2026-12-16, 새 linkbe.kr 채용 '인재풀 등록') — 코드 배포 전에 실행(지원자 상세·목록이 새 칸을 읽음)
-- 인재풀 등록 = 공고 없는 지원(job_id NULL) + 관심 분야(interest). 지원서의 '인재풀 동의'(선택)는 pool_agree
-- 되돌리기: ALTER TABLE hp_applicant DROP COLUMN pool_agree, DROP COLUMN interest; (job_id NULL 행을 지운 뒤) ALTER TABLE hp_applicant MODIFY job_id INT NOT NULL;
ALTER TABLE hp_applicant
    MODIFY job_id INT NULL,
    ADD COLUMN interest VARCHAR(20) NULL AFTER job_id,
    ADD COLUMN pool_agree TINYINT NOT NULL DEFAULT 0 AFTER portfolio_url;
