-- 근태 신청 사유·취소 기록(2026-12-16, 시안 02·12) — **코드 배포 전에 실행**(신청이 reason 칸, 취소가 새 표에 씀)
-- 취소는 지금처럼 lk_vacation 행을 지우고, 지우기 전 내용을 lk_vacation_cancelled에 남김(이전 취소 건은 없음)
-- 되돌리기: DROP TABLE lk_vacation_cancelled; ALTER TABLE lk_vacation DROP COLUMN reason;

ALTER TABLE lk_vacation ADD COLUMN reason VARCHAR(100) NULL;

CREATE TABLE lk_vacation_cancelled (
    id INT NOT NULL AUTO_INCREMENT,
    vacation_id INT NOT NULL,
    cp_id INT NOT NULL,
    user_id VARCHAR(150) NOT NULL,
    type VARCHAR(50) NOT NULL,
    date DATE NOT NULL,
    reason VARCHAR(100) NULL,
    applied_at DATETIME NULL,
    cancelled_by INT NULL,
    cancel_reason VARCHAR(200) NULL,
    cancelled_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_user (user_id, cancelled_at),
    KEY idx_cp (cp_id, date)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

SHOW COLUMNS FROM lk_vacation LIKE 'reason';
