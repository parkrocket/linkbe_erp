-- 사이트 설정(2026-12-15) — 코드 배포 전에 실행
-- 키 하나에 JSON 값: company(회사 정보), seo(페이지별 검색 제목·설명·공유 이미지). 회사 구분 없음(홈페이지 데이터)
CREATE TABLE hp_site_setting (
    skey VARCHAR(50) NOT NULL,
    value TEXT NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    updated_by VARCHAR(100) NOT NULL DEFAULT '',
    PRIMARY KEY (skey)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_general_ci;
