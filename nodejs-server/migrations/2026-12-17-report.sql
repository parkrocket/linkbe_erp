-- 개선안 리포트(12-17, 시안 관리자PC_15-4 신청 목록 · 15-5 작성·발송, linkbe.kr Page_개선안리포트_신청) — 코드 배포 전에 실행
-- linkbe.kr 무료 점검 → '개선안 리포트 받기' 신청이 여기로(예전엔 문의 kind 'report'). 신청자 정보는 고객 DB(이 표)에 쌓임
-- status: received 접수 · diagnosing 진단 중 · writing 작성 중 · review 검수 · sent 발송 완료 · consulted 상담 연결
-- deadline: 신청일로부터 영업일 5일(주말·lk_holiday 제외). check_json: 무료 점검 요약(신청 때 가져온 값, '다시 진단'하면 바뀜)
-- draft_json: 항목별 수정안·코드·문안(자동 초안 → 담당자가 고침). view_token: 고객 보기 링크(발송 때 만듦)
-- 되돌리기: DROP TABLE hp_report;
CREATE TABLE hp_report (
    id INT NOT NULL AUTO_INCREMENT,
    code VARCHAR(30) NOT NULL,
    site_url VARCHAR(300) NOT NULL,
    host VARCHAR(100) NOT NULL,
    company VARCHAR(100) NULL,
    name VARCHAR(30) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(150) NOT NULL,
    marketing TINYINT(1) NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'received',
    assignee INT NULL,
    reviewer INT NULL,
    deadline DATE NOT NULL,
    check_json MEDIUMTEXT NULL,
    draft_json MEDIUMTEXT NULL,
    memo TEXT NULL,
    view_token CHAR(32) NULL,
    sent_at DATETIME NULL,
    consulted_at DATETIME NULL,
    ip VARCHAR(45) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_code (code),
    UNIQUE KEY uq_view_token (view_token),
    INDEX idx_status (status, created_at),
    INDEX idx_ip (ip, created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
