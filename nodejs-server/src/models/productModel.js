const crypto = require('crypto');
const pool = require('../config/dbPromise');
const Order = require('./orderModel');

// 개인결제 상품(hp_product) — 모든 값은 바인딩, 명시 컬럼만
// 12-16(피그마 '2026-12-16 수정·추가'): company_name(관리용 업체명 — 공개 응답에 안 넣음, 검색에만), deadline(결제 기한),
// pay_methods(쉼표 목록, 비면 전부), short_code(바로가기 /pay/<코드> — 목록에서 숨긴 상품도 이 주소로는 열림)
const Product = {};

const DETAIL_COLUMNS = "id, title, company_name, price, DATE_FORMAT(deadline, '%Y-%m-%d') AS deadline, pay_methods, short_code, body_html, image_file_id, is_visible, sort_order, updated_at";
const LIST_COLUMNS = "id, title, price, DATE_FORMAT(deadline, '%Y-%m-%d') AS deadline, short_code, image_file_id";

// 바로가기 코드 — 헷갈리는 글자(0·O·1·I·L) 뺀 6자리, 첫 글자는 영문(숫자만이면 상품 번호로 읽힘)
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.randomBytes(6), (b, i) => CODE_CHARS[b % (i ? CODE_CHARS.length : 23)]).join('');
Product.newCode = newCode;

// LIKE 검색어 이스케이프(백슬래시 먼저)
const like = q => `%${q.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;

// 공개 목록: 노출 중인 것만, 본문 제외. q가 있으면 표시 이름·업체명(관리용)에서 찾음 — 업체명 자체는 응답에 안 넣음
Product.listVisible = async (q = '') => {
    const where = q ? ' AND (title LIKE ? OR company_name LIKE ?)' : '';
    const [rows] = await pool.query(`SELECT ${LIST_COLUMNS} FROM hp_product WHERE is_visible = 1${where} ORDER BY sort_order DESC, id DESC`, q ? [like(q), like(q)] : []);
    return rows;
};

Product.findVisible = async id => {
    const [rows] = await pool.query(`SELECT ${DETAIL_COLUMNS} FROM hp_product WHERE id = ? AND is_visible = 1`, [id]);
    return rows[0];
};

// 바로가기 코드로 — 숨긴 상품도(직접 보낸 링크)
Product.findByCode = async code => {
    const [rows] = await pool.query(`SELECT ${DETAIL_COLUMNS} FROM hp_product WHERE short_code = ?`, [code]);
    return rows[0];
};

Product.findById = async id => {
    const [rows] = await pool.query(`SELECT ${DETAIL_COLUMNS} FROM hp_product WHERE id = ?`, [id]);
    return rows[0];
};

// 관리 목록: 본문 제외, 주문 건수 포함
Product.listForAdmin = async ({ page = 1, size = 20 } = {}) => {
    page = Number(page);
    size = Number(size);
    const [rows] = await pool.query(
        "SELECT p.id, p.title, p.company_name, p.price, DATE_FORMAT(p.deadline, '%Y-%m-%d') AS deadline, p.short_code, p.image_file_id, p.is_visible, p.sort_order, p.updated_at, (SELECT COUNT(*) FROM hp_order o WHERE o.product_id = p.id) AS order_count FROM hp_product p ORDER BY p.sort_order DESC, p.id DESC LIMIT ? OFFSET ?",
        [size, (page - 1) * size],
    );
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM hp_product');
    return { rows, total: Number(n) };
};

// id가 없으면 등록(새 id·새 바로가기 코드), 있으면 수정(id). 다른 사람이 먼저 저장했으면(expectedUpdatedAt 불일치) 'conflict'
Product.save = async (id, { title, companyName, price, deadline, payMethods, bodyHtml, imageFileId, isVisible, sortOrder }, actorNo, expectedUpdatedAt = null) => {
    if (!id) {
        // 코드가 겹치면(아주 드묾) 다시 뽑아 3번까지
        for (let i = 0; ; i++) {
            try {
                const [result] = await pool.query(
                    'INSERT INTO hp_product (title, company_name, price, deadline, pay_methods, short_code, body_html, image_file_id, is_visible, sort_order, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                    [title, companyName, price, deadline, payMethods, newCode(), bodyHtml, imageFileId, isVisible, sortOrder, actorNo],
                );
                return result.insertId;
            } catch (error) {
                if (error.code !== 'ER_DUP_ENTRY' || !/short_code/.test(String(error.message)) || i >= 2) throw error;
            }
        }
    }
    const params = [title, companyName, price, deadline, payMethods, bodyHtml, imageFileId, isVisible, sortOrder, id];
    let where = 'WHERE id = ?';
    if (expectedUpdatedAt) {
        where += ' AND updated_at = ?';
        params.push(expectedUpdatedAt);
    }
    const [result] = await pool.query(
        `UPDATE hp_product SET title = ?, company_name = ?, price = ?, deadline = ?, pay_methods = ?, body_html = ?, image_file_id = ?, is_visible = ?, sort_order = ?, short_code = COALESCE(short_code, '${newCode()}') ${where}`,
        params,
    );
    return result.affectedRows === 1 ? id : 'conflict';
};

// 주문이 없을 때만 한 문장으로 삭제(경합 방지). 0행이면 주문 때문인지('has_orders') 없는 상품인지(false) 구분
Product.remove = async id => {
    const [result] = await pool.query('DELETE FROM hp_product WHERE id = ? AND NOT EXISTS (SELECT 1 FROM hp_order WHERE product_id = ?)', [id, id]);
    if (result.affectedRows === 1) return true;
    return (await Order.hasOrders(id)) ? 'has_orders' : false;
};

module.exports = Product;
