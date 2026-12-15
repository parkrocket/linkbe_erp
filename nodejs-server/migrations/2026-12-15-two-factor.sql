-- 2단계 인증(2026-12-15) — **코드 배포 전에 실행** (로그인이 two_factor·trusted_until·lk_login_challenge를 읽음)
-- 새 칸·표 추가만이라 예전 코드와 함께 있어도 안전 → 미리 실행해도 됨
-- 되돌리기: DROP TABLE lk_login_challenge; ALTER TABLE lk_user DROP COLUMN two_factor; ALTER TABLE lk_login_device DROP COLUMN trusted_until;

-- 1) 계정별 2단계 인증(최고 관리자는 값과 무관하게 항상)
ALTER TABLE lk_user ADD COLUMN two_factor TINYINT(1) NOT NULL DEFAULT 0;

-- 2) 이 기기 30일 묻지 않기(기기 = hb_device 쿠키)
ALTER TABLE lk_login_device ADD COLUMN trusted_until DATETIME NULL;

-- 3) 진행 중인 인증 — 번호는 해시만(sha256(챌린지 id + 번호)), 쓰거나 무효면 삭제
CREATE TABLE lk_login_challenge (
    id CHAR(43) NOT NULL,
    mb_no INT NOT NULL,
    code_hash CHAR(64) NOT NULL,
    remember TINYINT(1) NOT NULL DEFAULT 0,
    expires_at DATETIME NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    resend_count INT NOT NULL DEFAULT 0,
    last_sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_mb (mb_no)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

-- 확인
SELECT COUNT(*) AS two_factor_on FROM lk_user WHERE two_factor = 1 OR user_role = 'admin';
