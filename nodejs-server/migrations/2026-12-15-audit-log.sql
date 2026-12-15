-- 변경 기록(2026-12-15) — **코드 배포 전에 실행** (기록 쓰기가 ip·ua 칸을 씀, 없으면 권한·접속정보·연차 저장이 실패)
-- 새 칸·표 추가만이라 예전 코드와 함께 있어도 안전 → 미리 실행해도 됨
-- 되돌리기: DROP TABLE lk_security_log; 세 표에서 DROP COLUMN ip, DROP COLUMN ua

-- 1) 앞으로 생기는 기록의 접속 위치(IP · 브라우저/OS 요약) — 지난 기록은 NULL('—')
ALTER TABLE lk_perm_log ADD COLUMN ip VARCHAR(45) NULL, ADD COLUMN ua VARCHAR(60) NULL;
ALTER TABLE wk_credential_log ADD COLUMN ip VARCHAR(45) NULL, ADD COLUMN ua VARCHAR(60) NULL;
ALTER TABLE lk_balance_log ADD COLUMN ip VARCHAR(45) NULL, ADD COLUMN ua VARCHAR(60) NULL;

-- 2) 로그인 보안 사건(로그인 실패 반복 IP 자동 차단·2단계 인증 잠금) — cp_id NULL = 회사 공통
CREATE TABLE lk_security_log (
    id INT NOT NULL AUTO_INCREMENT,
    cp_id INT NULL,
    mb_no INT NULL,
    kind ENUM('ip_block', '2fa_lock') NOT NULL,
    summary VARCHAR(300) NOT NULL,
    ip VARCHAR(45) NULL,
    ua VARCHAR(60) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_time (created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;
