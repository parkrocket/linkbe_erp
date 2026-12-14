-- 웹 알림(2026-12-14) — 코드 배포 전에 실행
-- lk_notification: 알림 한 줄(받는 사람은 audience 권한으로), lk_notification_read: 사람별 읽음
-- 정렬 규칙은 lk_user와 같게(general_ci) — 문자 칸 JOIN은 없지만 나중 실수 방지
CREATE TABLE lk_notification (
    id INT NOT NULL AUTO_INCREMENT,
    cp_id INT NULL,
    audience VARCHAR(10) NOT NULL,
    target_mb_no INT NULL,
    category VARCHAR(10) NOT NULL,
    title VARCHAR(200) NOT NULL,
    body VARCHAR(300) NOT NULL DEFAULT '',
    href VARCHAR(300) NOT NULL,
    dedupe_key VARCHAR(100) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_dedupe (dedupe_key),
    INDEX idx_created (created_at),
    INDEX idx_audience (audience, cp_id, created_at),
    INDEX idx_target (target_mb_no, created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

CREATE TABLE lk_notification_read (
    notification_id INT NOT NULL,
    mb_no INT NOT NULL,
    read_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (notification_id, mb_no),
    INDEX idx_mb (mb_no)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;
