-- 문의 답변·내부 메모 기록(2026-12-16, 시안 15-1) — **코드 배포 전에 실행**(문의 상세가 이 표를 읽음)
-- kind reply = 고객에게 메일로 보낸 답변(보낸 뒤에만 저장), memo = 내부 메모(고객에게 안 보임)
-- 예전 hp_inquiry.admin_memo는 그대로 두고 상세에 '예전 메모'로 보여 줌
-- 되돌리기: DROP TABLE hp_inquiry_message;

CREATE TABLE hp_inquiry_message (
    id INT NOT NULL AUTO_INCREMENT,
    inquiry_id INT NOT NULL,
    kind ENUM('reply', 'memo') NOT NULL,
    body TEXT NOT NULL,
    mailed_to VARCHAR(150) NULL,
    created_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_inquiry (inquiry_id, id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

SHOW TABLES LIKE 'hp_inquiry_message';
