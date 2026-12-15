-- 견적·계약서 입금 등록·개인결제 연결(2026-12-15, 시안 05-5·05-7) — **코드 배포 전에 실행**(상세·입금 API가 새 표·칸을 읽음)
-- 새 표·칸 추가 + 기존 입금액을 '기존 입금' 한 줄로 옮김. 예전 코드와 함께 있어도 안전(예전 코드는 새 표를 안 봄)
-- wk_contract.paid_amount는 그대로 두고 입금 합계 캐시로 계속 씀
-- 되돌리기: DROP TABLE wk_contract_payment; ALTER TABLE wk_contract DROP COLUMN pay_product_id;

CREATE TABLE wk_contract_payment (
    id INT NOT NULL AUTO_INCREMENT,
    cp_id INT NOT NULL,
    contract_id INT NOT NULL,
    paid_on DATE NOT NULL,
    amount BIGINT NOT NULL,
    kind ENUM('deposit', 'middle', 'balance', 'etc') NOT NULL DEFAULT 'etc',
    payer VARCHAR(100) NOT NULL DEFAULT '',
    account VARCHAR(100) NOT NULL DEFAULT '',
    memo VARCHAR(200) NOT NULL DEFAULT '',
    created_by INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_contract (cp_id, contract_id, paid_on)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

ALTER TABLE wk_contract ADD COLUMN pay_product_id INT NULL;

-- 기존 입금액 → 한 줄(다시 실행해도 겹치지 않게 입금 줄이 없는 견적만)
INSERT INTO wk_contract_payment (cp_id, contract_id, paid_on, amount, kind, memo)
SELECT c.cp_id, c.id, COALESCE(c.contract_date, c.doc_date, DATE(c.created_at)), c.paid_amount, 'etc', '기존 입금(이전 기록)'
FROM wk_contract c
WHERE c.paid_amount <> 0 AND NOT EXISTS (SELECT 1 FROM wk_contract_payment p WHERE p.contract_id = c.id);

SELECT COUNT(*) AS payments FROM wk_contract_payment;
