-- 견적·계약서 고객에게 보내기·발송 이력(2026-12-16, 시안 05-4·05-6) — **코드 배포 전에 실행**(보내기·이력·보기 링크가 이 표를 씀)
-- 사용자 결정: PDF 첨부 대신 '보기 링크'(30일, 끊기 가능). 보낼 때의 문서(양식을 채운 HTML·CSS)를 그대로 저장 → 고객은 보낸 그대로 봄
-- 링크 토큰은 sha256 해시만 저장(원문은 메일에만). 메일을 못 보내면 저장하지 않음
-- 되돌리기: DROP TABLE wk_contract_send;

CREATE TABLE wk_contract_send (
    id INT NOT NULL AUTO_INCREMENT,
    cp_id INT NOT NULL,
    contract_id INT NOT NULL,
    kind ENUM('estimate', 'contract') NOT NULL,
    to_email VARCHAR(500) NOT NULL,
    subject VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    doc_title VARCHAR(200) NOT NULL,
    doc_css MEDIUMTEXT NOT NULL,
    doc_html MEDIUMTEXT NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    revoked_at DATETIME NULL,
    first_viewed_at DATETIME NULL,
    view_count INT NOT NULL DEFAULT 0,
    sent_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_token (token_hash),
    KEY idx_contract (cp_id, contract_id, id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

SHOW TABLES LIKE 'wk_contract_send';
