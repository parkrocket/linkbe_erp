-- 채용(2026-12-15) — 코드 배포 전에 실행
-- hp_job: 채용공고, hp_applicant: 지원자(서류는 기존 hp_file에 owner_type 'applicant', 비공개)
-- 정렬 규칙은 기존 표와 같게(general_ci)
CREATE TABLE hp_job (
    id INT NOT NULL AUTO_INCREMENT,
    title VARCHAR(200) NOT NULL,
    job_group VARCHAR(20) NOT NULL,
    career VARCHAR(50) NOT NULL DEFAULT '',
    employment_type VARCHAR(20) NOT NULL,
    duties TEXT NULL,
    requirements TEXT NULL,
    preferred TEXT NULL,
    conditions TEXT NULL,
    period_type VARCHAR(10) NOT NULL DEFAULT 'always',
    deadline DATE NULL,
    auto_close TINYINT NOT NULL DEFAULT 1,
    stages VARCHAR(250) NOT NULL DEFAULT '',
    want_portfolio TINYINT NOT NULL DEFAULT 1,
    want_intro TINYINT NOT NULL DEFAULT 1,
    notify_email VARCHAR(150) NOT NULL DEFAULT '',
    status VARCHAR(10) NOT NULL DEFAULT 'draft',
    sort_order INT NOT NULL DEFAULT 0,
    published_at DATETIME NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    INDEX idx_status (status, sort_order)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

CREATE TABLE hp_applicant (
    id INT NOT NULL AUTO_INCREMENT,
    job_id INT NOT NULL,
    name VARCHAR(50) NOT NULL,
    email VARCHAR(150) NOT NULL,
    phone VARCHAR(30) NOT NULL,
    career_note VARCHAR(200) NOT NULL DEFAULT '',
    intro TEXT NULL,
    portfolio_url VARCHAR(300) NULL,
    stage VARCHAR(10) NOT NULL DEFAULT 'review',
    admin_memo TEXT NULL,
    ip VARCHAR(45) NOT NULL DEFAULT '',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    stage_changed_at DATETIME NULL,
    PRIMARY KEY (id),
    INDEX idx_job (job_id, stage),
    INDEX idx_ip (ip, created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;
