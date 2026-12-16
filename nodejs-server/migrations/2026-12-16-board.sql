-- 게시판·FAQ·안내 페이지 보강(2026-12-16, 시안 46·46-1·46-2·19) — **코드 배포 전에 실행**(목록·저장이 새 칸을 읽고 씀)
-- 공지: 분류(category: notice|event|recruit, 비면 공지)·상단 고정·NEW 표시·예약 게시(publish_at)·조회수·검색 노출 문구, 첨부는 hp_file(owner_type 'post')
-- FAQ: 분류·메인 노출(최대 5개 — 서버가 검사) / 안내 페이지: 시행일·버전, 저장 때마다 이전 본문을 hp_page_version에 보관
-- 되돌리기: DROP TABLE hp_page_version;
--   ALTER TABLE hp_page DROP COLUMN effective_date, DROP COLUMN version;
--   ALTER TABLE hp_faq DROP COLUMN category, DROP COLUMN show_on_main;
--   ALTER TABLE hp_post DROP COLUMN is_pinned, DROP COLUMN show_new, DROP COLUMN publish_at, DROP COLUMN view_count, DROP COLUMN seo_title, DROP COLUMN seo_desc;

ALTER TABLE hp_post
    ADD COLUMN is_pinned TINYINT(1) NOT NULL DEFAULT 0,
    ADD COLUMN show_new TINYINT(1) NOT NULL DEFAULT 1,
    ADD COLUMN publish_at DATETIME NULL,
    ADD COLUMN view_count INT NOT NULL DEFAULT 0,
    ADD COLUMN seo_title VARCHAR(200) NULL,
    ADD COLUMN seo_desc VARCHAR(300) NULL;

ALTER TABLE hp_faq
    ADD COLUMN category VARCHAR(30) NULL,
    ADD COLUMN show_on_main TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE hp_page
    ADD COLUMN effective_date DATE NULL,
    ADD COLUMN version INT NOT NULL DEFAULT 1;

CREATE TABLE hp_page_version (
    id INT NOT NULL AUTO_INCREMENT,
    slug VARCHAR(50) NOT NULL,
    version INT NOT NULL,
    title VARCHAR(200) NOT NULL,
    body_html MEDIUMTEXT NOT NULL,
    effective_date DATE NULL,
    saved_by INT NULL,
    saved_at DATETIME NULL,
    PRIMARY KEY (id),
    KEY idx_slug (slug, version)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

SHOW COLUMNS FROM hp_post LIKE 'publish_at';
