-- 계정·권한 묶음(2026-12-15) 2/2 — **push 직전에 실행** (예전 코드는 바뀐 audience 알림을 못 봄, 다시 실행해도 안전)
-- 먼저 2026-12-15-permission.sql 실행

-- 알림 받는 쪽(audience)을 메뉴 키로 — 예전 행은 주소(href)로 메뉴를 정함
ALTER TABLE lk_notification MODIFY audience VARCHAR(20) NOT NULL;
UPDATE lk_notification
SET audience = CASE
        WHEN href LIKE '/admin/pending%' THEN 'pending'
        WHEN href LIKE '/admin/leaves%' THEN 'leaves'
        WHEN href LIKE '/admin/homepage/inquiries%' THEN 'inquiries'
        WHEN href LIKE '/admin/homepage/orders%' THEN 'shop'
        WHEN href LIKE '/admin/recruit%' THEN 'recruit'
        WHEN href LIKE '/work/expense%' THEN 'expense'
        WHEN href LIKE '/work/site-contracts%' THEN 'siteContracts'
        WHEN href LIKE '/admin/blocked-ips%' OR href LIKE '/admin/site%' THEN 'site'
        ELSE 'accounts'
    END
WHERE audience IN ('admin', 'homepage', 'expense', 'workdoc');

SELECT audience, COUNT(*) AS n FROM lk_notification GROUP BY audience;
