-- 관리 보강(2026-12-16, 시안 15·07-1) — **코드 배포 전에 실행**(문의 목록·상세, 계약 관리 목록·저장이 새 칸을 읽고 씀)
-- 문의 담당자 = lk_user.mb_no(비면 미배정, 지정되면 그 직원에게 웹 알림)
-- 계약 만료 알림 시작 = 60·30·7일 전 중 하나(기본 60 — 지금처럼 D-60·30·7 모두). 30이면 D-30·7만, 7이면 D-7만
-- 되돌리기: ALTER TABLE hp_inquiry DROP COLUMN assignee; ALTER TABLE wk_site_contract DROP COLUMN alert_days;

ALTER TABLE hp_inquiry ADD COLUMN assignee INT NULL;
ALTER TABLE wk_site_contract ADD COLUMN alert_days TINYINT NOT NULL DEFAULT 60;

SHOW COLUMNS FROM wk_site_contract LIKE 'alert_days';
