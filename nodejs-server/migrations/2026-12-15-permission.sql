-- 계정·권한 묶음(2026-12-15) — **코드 배포 전에 실행** (requireAuth가 perm_override·묶음 표를 읽음)
-- 배포 직후에도 모든 사람의 접근 범위가 지금과 같도록 예전 스위치를 개별 조정(+추가)으로 옮김
-- 되돌리기: DROP TABLE lk_perm_log, lk_user_perm_group, lk_perm_group;
--           ALTER TABLE lk_user DROP COLUMN perm_override, DROP COLUMN perm_updated_at;
--           (알림 audience는 예전 값으로 돌리지 않음 — 예전 코드에선 바뀐 알림이 안 보일 뿐)

-- 1) 권한 묶음 — perms: {"메뉴 키":"view"|"edit"}, kind base=직원(기본, 모두 자동) super=최고 관리자(고정)
CREATE TABLE lk_perm_group (
    id INT NOT NULL AUTO_INCREMENT,
    cp_id INT NOT NULL,
    name VARCHAR(40) NOT NULL,
    kind ENUM('base', 'super', 'custom') NOT NULL DEFAULT 'custom',
    perms JSON NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_cp (cp_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

-- 2) 사람 ↔ 묶음(custom만 — base는 연결 없이 모두, super는 lk_user.user_role='admin')
CREATE TABLE lk_user_perm_group (
    mb_no INT NOT NULL,
    group_id INT NOT NULL,
    PRIMARY KEY (mb_no, group_id),
    KEY idx_group (group_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

-- 3) 권한 변경 기록(기능 36 '변경 기록' 화면이 보여 줄 원본)
CREATE TABLE lk_perm_log (
    id INT NOT NULL AUTO_INCREMENT,
    cp_id INT NOT NULL,
    actor_mb_no INT NOT NULL,
    target_type ENUM('user', 'group') NOT NULL,
    target_id INT NOT NULL,
    summary VARCHAR(300) NOT NULL,
    before_json JSON NULL,
    after_json JSON NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_cp_time (cp_id, created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;

-- 4) 사람별 개별 조정 {"메뉴 키":"none"|"view"|"edit"} + 동시 수정 확인용 시각
ALTER TABLE lk_user ADD COLUMN perm_override JSON NULL, ADD COLUMN perm_updated_at DATETIME NULL;

-- 5) 회사마다 기본 묶음 6개(예시 4개는 아무에게도 연결 안 함 — 관리자가 정리할 때 씀)
INSERT INTO lk_perm_group (cp_id, name, kind, perms, sort_order)
SELECT c.cp_id, g.name, g.kind, CAST(g.perms AS JSON), g.ord
FROM lk_company c
CROSS JOIN (
    SELECT '직원 (기본)' AS name, 'base' AS kind, '{}' AS perms, 0 AS ord
    UNION ALL SELECT '영업 · 상담', 'custom', '{"contracts":"edit","siteContracts":"edit","inquiries":"edit","shop":"edit"}', 1
    UNION ALL SELECT '콘텐츠 · 디자인', 'custom', '{"recruit":"edit","board":"edit","popup":"edit"}', 2
    UNION ALL SELECT '인사', 'custom', '{"pending":"edit","members":"edit","leaves":"edit","balances":"edit","org":"edit"}', 3
    UNION ALL SELECT '경영지원', 'custom', '{"ledger":"edit","expense":"edit"}', 4
    UNION ALL SELECT '최고 관리자', 'super', '{}', 99
) g;

-- 6) 예전 스위치 → 개별 +추가(수정). 관리자는 그대로 최고 관리자(user_role)라 옮기지 않음
UPDATE lk_user
SET perm_override = JSON_MERGE_PATCH(
        '{}',
        IF(homepage_access = 1, '{"inquiries":"edit","shop":"edit","recruit":"edit","board":"edit","popup":"edit"}', '{}'),
        IF(work_doc_access = 1, '{"contracts":"edit","ledger":"edit","siteContracts":"edit"}', '{}'),
        IF(expense_approver = 1, '{"expense":"edit"}', '{}'),
        IF(client_secret_access = 1, '{"clients":"edit"}', '{}')
    )
WHERE user_role <> 'admin'
  AND (homepage_access = 1 OR work_doc_access = 1 OR expense_approver = 1 OR client_secret_access = 1);

-- 7) 알림 받는 쪽(audience)을 메뉴 키로 — 예전 행은 주소(href)로 메뉴를 정함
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

-- 확인(건수만)
SELECT COUNT(*) AS perm_groups FROM lk_perm_group;
SELECT COUNT(*) AS users_with_override FROM lk_user WHERE perm_override IS NOT NULL;
SELECT audience, COUNT(*) AS n FROM lk_notification GROUP BY audience;
