-- 고객 회원·개인결제 개편(2026-12-16, 피그마 '2026-12-16 수정·추가') — 코드 배포 전에 실행(목록·상세·회원 정보가 새 칸을 읽음)
-- hp_member.company: 회원가입 '회사명(선택)'. 로그인은 이메일(기존 아이디도 계속 받음 — 코드), 새 회원은 login_id 비움
-- hp_product: company_name(관리용 업체명 — 공개 안 함, 검색용) · deadline(결제 기한) · pay_methods(쉼표 목록, 비면 전부) · short_code(바로가기 /pay/<코드>)
-- 되돌리기: ALTER TABLE hp_member DROP COLUMN company; ALTER TABLE hp_product DROP INDEX uq_short_code, DROP COLUMN short_code, DROP COLUMN pay_methods, DROP COLUMN deadline, DROP COLUMN company_name;
ALTER TABLE hp_member ADD COLUMN company VARCHAR(100) NULL AFTER phone;

ALTER TABLE hp_product
    ADD COLUMN company_name VARCHAR(100) NULL AFTER title,
    ADD COLUMN deadline DATE NULL AFTER price,
    ADD COLUMN pay_methods VARCHAR(30) NULL AFTER deadline,
    ADD COLUMN short_code CHAR(6) NULL AFTER pay_methods,
    ADD UNIQUE KEY uq_short_code (short_code);

-- 기존 상품에도 바로가기 코드(P + MD5 앞 5자 — 첫 글자 영문이라 상품 번호와 안 헷갈림, 겹치면 이 줄만 다시 실행)
UPDATE hp_product SET short_code = CONCAT('P', UPPER(LEFT(MD5(CONCAT(id, '-', RAND())), 5))) WHERE short_code IS NULL;
