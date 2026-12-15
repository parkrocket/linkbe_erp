-- 로그인 보호(2026-12-15) — 코드 배포 전에 실행
-- 1) 차단 IP에 만료 시각(NULL = 영구 — 지금까지의 수동 차단은 그대로 영구)
ALTER TABLE lk_blocked_ip ADD COLUMN expires_at DATETIME NULL AFTER created_at;

-- 2) 직원별 로그인 기기(기기 쿠키 hb_device) — 처음 보는 기기면 본인에게 알림
CREATE TABLE lk_login_device (
    mb_no INT NOT NULL,
    device_id CHAR(36) NOT NULL,
    user_agent VARCHAR(255) NOT NULL DEFAULT '',
    first_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (mb_no, device_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;
