// 상단 통합 검색 — 묶음별 LIKE 조회(최대 5건 + 전체 건수). 화면에 보일 칸만 고름(연락처·이메일·비밀번호·메모 없음)
const pool = require('../config/dbPromise');

const Search = {};
const LIMIT = 5;

// LIKE 와일드카드 이스케이프 후 앞뒤 % (contractModel·orderModel과 같은 규칙)
Search.likeOf = q => `%${q.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;

// 같은 조건으로 목록(최신 5건)과 건수를 함께 — where는 '? 자리'만 쓰는 고정 문자열
const find = async (columns, from, where, params) => {
    const [[rows], [[{ n }]]] = await Promise.all([
        pool.query(`SELECT ${columns} FROM ${from} WHERE ${where} ORDER BY 1 DESC LIMIT ${LIMIT}`, params),
        pool.query(`SELECT COUNT(*) AS n FROM ${from} WHERE ${where}`, params),
    ]);
    return { rows, total: Number(n) };
};

// 홈페이지 데이터(hp_*)는 회사 구분이 없음 — 권한(홈페이지)으로만 거름
Search.inquiries = like => find("id, kind, name, company, status, DATE_FORMAT(created_at, '%m-%d') AS md", 'hp_inquiry', '(company LIKE ? OR name LIKE ?)', [like, like]);
Search.orders = like =>
    find('id, order_no, product_title, buyer_name, amount, status', 'hp_order', '(order_no LIKE ? OR buyer_name LIKE ? OR product_title LIKE ?)', [like, like, like]);
Search.members = like => find('id, login_id, name, status', 'hp_member', '(name LIKE ? OR login_id LIKE ?)', [like, like]);

// 회사 범위 데이터
Search.contracts = (cpId, like) =>
    find('id, doc_no, company_name, project_name', 'wk_contract', 'cp_id = ? AND (company_name LIKE ? OR project_name LIKE ? OR doc_no LIKE ?)', [cpId, like, like, like]);
// 거래처는 업체 이름만(항목·비밀번호·메모는 검색 안 함)
Search.clients = (cpId, like) => find('id, name, kind', 'wk_client', 'cp_id = ? AND name LIKE ?', [cpId, like]);
// 직원: 이름·이메일로 찾되 응답은 이름·부서·상태만. 부서는 숫자 키로 연결(문자 칸 비교 없음)
Search.staff = (cpId, like) =>
    find(
        'u.mb_no, u.user_name, d.name AS dept_name, u.user_status',
        'lk_user u LEFT JOIN lk_department d ON d.id = u.dept_id',
        'u.cp_id = ? AND (u.user_name LIKE ? OR u.user_id LIKE ?)',
        [cpId, like, like],
    );

module.exports = Search;
