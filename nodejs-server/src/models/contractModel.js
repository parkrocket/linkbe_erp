const pool = require('../config/dbPromise');
const { RECEIVABLE_SQL, vat } = require('../utils/contractCalc');

// 견적·계약서(wk_contract) — 모든 조회·변경은 cp_id 범위, 값은 바인딩.
// 품목·담당자(wk_contract_item·wk_contract_manager)는 cp_id가 없으므로 반드시 cp_id로 확인된 contract_id로만 접근
const Contract = {};

// LIKE 와일드카드 이스케이프 (orderModel과 같은 방식)
const escapeLike = q => q.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');

const DATE_F = "'%Y-%m-%d'";
const DATETIME_F = "'%Y-%m-%d %H:%i:%s'";
// 표시용 KST 문자열(세션 시간대 → +09:00). 동시 수정 검사용 updated_at과는 별개
const KST = col => `DATE_FORMAT(CONVERT_TZ(${col}, @@session.time_zone, '+09:00'), ${DATETIME_F})`;
// KST 현재 시각 기준 문서번호 앞부분 (서버·DB 시간대가 달라 SQL 안에서 계산)
const DOC_NO_BASE_SQL = "DATE_FORMAT(CONVERT_TZ(NOW(), @@session.time_zone, '+09:00'), '%Y%m%d%H%i%s')"; // 예전 사이트와 같은 14자리(date('YmdHis'))

// 상태별 WHERE 조각 — 우선순위: 취소 → 보류 → 완납 → 미수 → 진행
const STATUS_SQL = {
    cancelled: 'is_cancelled = 1',
    hold: 'is_cancelled = 0 AND is_hold = 1',
    paid: 'is_cancelled = 0 AND is_hold = 0 AND is_paid_full = 1',
    unpaid: `is_cancelled = 0 AND is_hold = 0 AND is_paid_full = 0 AND (${RECEIVABLE_SQL}) > 0`,
    active: `is_cancelled = 0 AND is_hold = 0 AND is_paid_full = 0 AND (${RECEIVABLE_SQL}) <= 0`,
};

// [DB 칸, 입력 키] — 계약 본문 칸(문서번호·작성자 제외)
const FIELDS = [
    ['category_id', 'categoryId'], ['company_name', 'companyName'], ['biz_no', 'bizNo'], ['ceo_name', 'ceoName'],
    ['company_email', 'companyEmail'], ['project_name', 'projectName'], ['doc_date', 'docDate'], ['contract_date', 'contractDate'],
    ['delivery_date', 'deliveryDate'], ['work_period', 'workPeriod'], ['memo', 'memo'], ['link1', 'link1'], ['link2', 'link2'],
    ['total', 'total'], ['deposit', 'deposit'], ['balance', 'balance'], ['paid_amount', 'paidAmount'],
    ['is_hold', 'isHold'], ['is_cancelled', 'isCancelled'], ['is_paid_full', 'isPaidFull'], ['invoice_issued', 'invoiceIssued'],
    ['ops_server1', 'opsServer1'], ['ops_server2', 'opsServer2'], ['ops_spend', 'opsSpend'], ['ops_site', 'opsSite'],
];
const fieldValues = (value, fields = FIELDS) => fields.map(([, key]) => (typeof value[key] === 'boolean' ? Number(value[key]) : value[key]));
// 수정은 입금액을 바꾸지 않음 — 입금 등록(wk_contract_payment) 합계가 정함(05-5)
const UPDATE_FIELDS = FIELDS.filter(([col]) => col !== 'paid_amount');

const LIST_COLUMNS = `id, doc_no, category_id, (SELECT name FROM wk_doc_category WHERE id = wk_contract.category_id AND cp_id = wk_contract.cp_id) AS category_name, company_name, project_name, DATE_FORMAT(contract_date, ${DATE_F}) AS contract_date, DATE_FORMAT(delivery_date, ${DATE_F}) AS delivery_date, total, paid_amount, ${RECEIVABLE_SQL} AS receivable, is_hold, is_cancelled, is_paid_full, invoice_issued, ${KST('created_at')} AS created_at`;

// 업체명 LIKE 조건 (list·companyTotals 공통)
const companyLike = (conds, params, q) => {
    if (!q) return;
    conds.push('company_name LIKE ?');
    params.push(`%${escapeLike(q)}%`);
};

Contract.list = async (cpId, { categoryId, status, from, to, q, page = 1, size = 50 } = {}) => {
    const conds = ['cp_id = ?'];
    const params = [cpId];
    if (categoryId) (conds.push('category_id = ?'), params.push(categoryId));
    if (STATUS_SQL[status]) conds.push(`(${STATUS_SQL[status]})`);
    if (from) (conds.push('contract_date >= ?'), params.push(from));
    if (to) (conds.push('contract_date <= ?'), params.push(to));
    companyLike(conds, params, q);
    const where = ` WHERE ${conds.join(' AND ')}`;
    const [rows] = await pool.query(
        `SELECT ${LIST_COLUMNS} FROM wk_contract${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
        [...params, size, (page - 1) * size],
    );
    const [[count]] = await pool.query(`SELECT COUNT(*) AS n FROM wk_contract${where}`, params);
    return { rows, total: Number(count.n) };
};

// 목록 위 요약(12-14 시안) — 상태별 건수, 이번 달(KST) 계약 건수·총액(VAT 포함), 미수 합계, 미수 있는데 계산서 미발행 건수
// 필터와 무관한 회사 전체 값. 부가세는 contractCalc와 같은 floor
Contract.summary = async cpId => {
    const sum = cond => `COALESCE(SUM(CASE WHEN ${cond} THEN 1 ELSE 0 END), 0)`;
    const thisMonth = "DATE_FORMAT(contract_date, '%Y-%m') = DATE_FORMAT(CONVERT_TZ(NOW(), @@session.time_zone, '+09:00'), '%Y-%m')";
    const [[r]] = await pool.query(
        `SELECT COUNT(*) AS total,
                ${Object.entries(STATUS_SQL).map(([k, cond]) => `${sum(cond)} AS st_${k}`).join(', ')},
                ${sum(thisMonth)} AS month_count,
                COALESCE(SUM(CASE WHEN ${thisMonth} THEN total + IF(total >= 0, FLOOR(total * 0.1), -FLOOR(-total * 0.1)) ELSE 0 END), 0) AS month_total,
                COALESCE(SUM(CASE WHEN ${STATUS_SQL.unpaid} THEN ${RECEIVABLE_SQL} ELSE 0 END), 0) AS receivable,
                ${sum(`${STATUS_SQL.unpaid} AND invoice_issued = 0`)} AS no_invoice
         FROM wk_contract WHERE cp_id = ?`,
        [cpId],
    );
    return {
        total: Number(r.total),
        byStatus: Object.fromEntries(Object.keys(STATUS_SQL).map(k => [k, Number(r[`st_${k}`])])),
        monthCount: Number(r.month_count),
        monthTotal: Number(r.month_total),
        receivable: Number(r.receivable),
        noInvoice: Number(r.no_invoice),
    };
};

Contract.companyTotals = async (cpId, q) => {
    const conds = ['cp_id = ?'];
    const params = [cpId];
    companyLike(conds, params, q);
    const [[r]] = await pool.query(
        `SELECT COALESCE(SUM(paid_amount), 0) AS paid, COALESCE(SUM(${RECEIVABLE_SQL}), 0) AS receivable FROM wk_contract WHERE ${conds.join(' AND ')}`,
        params,
    );
    return { paid: Number(r.paid), receivable: Number(r.receivable) };
};

Contract.findById = async (cpId, id) => {
    const [rows] = await pool.query(
        `SELECT id, cp_id, doc_no, category_id, company_name, biz_no, ceo_name, company_email, project_name, DATE_FORMAT(doc_date, ${DATE_F}) AS doc_date, DATE_FORMAT(contract_date, ${DATE_F}) AS contract_date, DATE_FORMAT(delivery_date, ${DATE_F}) AS delivery_date, work_period, memo, link1, link2, total, deposit, balance, paid_amount, is_hold, is_cancelled, is_paid_full, invoice_issued, ops_server1, ops_server2, ops_spend, ops_site, pay_product_id, created_by, ${KST('created_at')} AS created_at, DATE_FORMAT(updated_at, ${DATETIME_F}) AS updated_at, ${KST('updated_at')} AS updated_at_kst FROM wk_contract WHERE cp_id = ? AND id = ?`,
        [cpId, id],
    );
    const contract = rows[0];
    if (!contract) return undefined; // 다른 회사·없는 계약이면 품목은 조회하지 않음
    const [items] = await pool.query(
        'SELECT id, sort, group_name, content, unit_price, qty, period, note, kind FROM wk_contract_item WHERE contract_id = ? ORDER BY sort, id',
        [contract.id],
    );
    const [managers] = await pool.query(
        'SELECT id, sort, name, phone, email, memo FROM wk_contract_manager WHERE contract_id = ? ORDER BY sort, id',
        [contract.id],
    );
    return { ...contract, items, managers };
};

// 품목·담당자 일괄 삽입 (sort = 배열 순서). contractId는 호출부가 cp_id로 확인한 값
const insertChildren = async (conn, contractId, { items, managers }) => {
    if (items.length) {
        await conn.query('INSERT INTO wk_contract_item (contract_id, sort, group_name, content, unit_price, qty, period, note, kind) VALUES ?', [
            items.map((it, i) => [contractId, i, it.groupName, it.content, it.unitPrice, it.qty, it.period, it.note, it.kind]),
        ]);
    }
    if (managers.length) {
        await conn.query('INSERT INTO wk_contract_manager (contract_id, sort, name, phone, email, memo) VALUES ?', [
            managers.map((m, i) => [contractId, i, m.name, m.phone, m.email, m.memo]),
        ]);
    }
};

// 분류가 같은 회사 것인지 (없으면 true)
const categoryOk = async (conn, cpId, categoryId) => {
    if (!categoryId) return true;
    const [rows] = await conn.query('SELECT id FROM wk_doc_category WHERE cp_id = ? AND id = ?', [cpId, categoryId]);
    return rows.length > 0;
};

// 문서번호: KST YYYYMMDDHHmmss(예전 사이트와 같은 형식), 같은 회사에 있으면 -2, -3… 비는 번호
Contract.nextDocNo = async (conn, cpId) => {
    const [[{ base }]] = await conn.query(`SELECT ${DOC_NO_BASE_SQL} AS base`);
    const [rows] = await conn.query('SELECT doc_no FROM wk_contract WHERE cp_id = ? AND (doc_no = ? OR doc_no LIKE ?)', [cpId, base, `${base}-%`]);
    const used = new Set(rows.map(r => r.doc_no));
    if (!used.has(base)) return base;
    let n = 2;
    while (used.has(`${base}-${n}`)) n += 1;
    return `${base}-${n}`;
};

// 반환: 새 id, 분류가 다른 회사 것이면 null
Contract.create = async (cpId, value, createdBy) => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        if (!(await categoryOk(conn, cpId, value.categoryId))) {
            await conn.rollback();
            return null;
        }
        const docNo = value.docNo || (await Contract.nextDocNo(conn, cpId));
        const [result] = await conn.query(
            `INSERT INTO wk_contract (cp_id, doc_no, created_by, ${FIELDS.map(f => f[0]).join(', ')}) VALUES (?, ?, ?, ${FIELDS.map(() => '?').join(', ')})`,
            [cpId, docNo, createdBy, ...fieldValues(value)],
        );
        await insertChildren(conn, result.insertId, value);
        // 새 견적에 입금액을 적었으면 첫 입금 한 줄(입금 목록과 합계가 맞게)
        if (Number(value.paidAmount))
            await conn.query("INSERT INTO wk_contract_payment (cp_id, contract_id, paid_on, amount, kind, memo, created_by) VALUES (?, ?, COALESCE(?, CURDATE()), ?, 'etc', '작성 때 입력', ?)", [
                cpId,
                result.insertId,
                value.contractDate || value.docDate || null,
                value.paidAmount,
                createdBy,
            ]);
        await conn.commit();
        return result.insertId;
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

// 반환: 'ok' | 'changed'(그 사이 다른 사람이 저장) | 'missing' | 'invalid'(분류가 다른 회사 것)
// affectedRows는 mysql2 기본(FOUND_ROWS)이라 값이 같아도 조건에 맞으면 1
Contract.update = async (cpId, id, value) => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        if (!(await categoryOk(conn, cpId, value.categoryId))) {
            await conn.rollback();
            return 'invalid';
        }
        const [result] = await conn.query(
            `UPDATE wk_contract SET doc_no = IF(? = '', doc_no, ?), ${UPDATE_FIELDS.map(f => `${f[0]} = ?`).join(', ')}, updated_at = NOW() WHERE cp_id = ? AND id = ? AND DATE_FORMAT(updated_at, ${DATETIME_F}) = ?`,
            [value.docNo || '', value.docNo || '', ...fieldValues(value, UPDATE_FIELDS), cpId, id, value.updatedAt || ''],
        );
        if (result.affectedRows === 0) {
            const [rows] = await conn.query('SELECT id FROM wk_contract WHERE cp_id = ? AND id = ?', [cpId, id]);
            await conn.rollback();
            return rows.length ? 'changed' : 'missing';
        }
        await conn.query('DELETE FROM wk_contract_item WHERE contract_id = ?', [id]);
        await conn.query('DELETE FROM wk_contract_manager WHERE contract_id = ?', [id]);
        await insertChildren(conn, id, value);
        await conn.commit();
        return 'ok';
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

Contract.remove = async (cpId, id) => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [result] = await conn.query('DELETE FROM wk_contract WHERE cp_id = ? AND id = ?', [cpId, id]);
        if (result.affectedRows === 0) {
            await conn.rollback();
            return false;
        }
        await conn.query('DELETE FROM wk_contract_item WHERE contract_id = ?', [id]);
        await conn.query('DELETE FROM wk_contract_manager WHERE contract_id = ?', [id]);
        await conn.query('DELETE FROM wk_contract_payment WHERE contract_id = ?', [id]);
        await conn.commit();
        return true;
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

// 업체 자동 완성: 업체명 앞부분 일치, 업체마다 가장 최근 계약 1건 + 첫 담당자
Contract.companies = async (cpId, q) => {
    const [rows] = await pool.query(
        `SELECT c.company_name, c.biz_no, c.ceo_name, c.company_email, COALESCE(m.name, '') AS manager_name, COALESCE(m.phone, '') AS manager_phone, COALESCE(m.email, '') AS manager_email
         FROM wk_contract c
         LEFT JOIN wk_contract_manager m ON m.contract_id = c.id AND m.id = (SELECT id FROM wk_contract_manager WHERE contract_id = c.id ORDER BY sort, id LIMIT 1)
         WHERE c.cp_id = ? AND c.company_name LIKE ? AND c.id = (SELECT MAX(c2.id) FROM wk_contract c2 WHERE c2.cp_id = c.cp_id AND c2.company_name = c.company_name)
         ORDER BY c.company_name LIMIT 10`,
        [cpId, `${escapeLike(q || '')}%`],
    );
    return rows;
};

module.exports = Contract;

// ── 입금 등록(시안 05-5) — wk_contract_payment 한 줄씩, wk_contract.paid_amount는 그 합계 캐시 ──
const PAYMENT_KINDS = ['deposit', 'middle', 'balance', 'etc'];
Contract.PAYMENT_KINDS = PAYMENT_KINDS;

Contract.payments = async (cpId, id) => {
    const [rows] = await pool.query(
        `SELECT p.id, DATE_FORMAT(p.paid_on, ${DATE_F}) AS paid_on, p.amount, p.kind, p.payer, p.account, p.memo, ${KST('p.created_at')} AS created_at, u.user_name AS created_by_name
         FROM wk_contract_payment p LEFT JOIN lk_user u ON u.mb_no = p.created_by WHERE p.cp_id = ? AND p.contract_id = ? ORDER BY p.paid_on, p.id`,
        [cpId, id],
    );
    return rows;
};

// 입금 추가·삭제 공통 — 견적 행 잠금 → 바꾸기 → 합계 다시 계산, 남은 금액 ≤ 0이면 완납·아니면 완납 해제. 견적이 없으면 null
async function withPayments(cpId, id, change) {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [[c]] = await conn.query('SELECT id, total FROM wk_contract WHERE cp_id = ? AND id = ? FOR UPDATE', [cpId, id]);
        if (!c) {
            await conn.rollback();
            return null;
        }
        const ok = await change(conn);
        if (!ok) {
            await conn.rollback();
            return null;
        }
        const [[s]] = await conn.query('SELECT COALESCE(SUM(amount), 0) AS paid FROM wk_contract_payment WHERE contract_id = ?', [id]);
        const paid = Number(s.paid);
        const due = Number(c.total) + vat(Number(c.total));
        const paidFull = due > 0 && paid >= due ? 1 : 0;
        await conn.query('UPDATE wk_contract SET paid_amount = ?, is_paid_full = ? WHERE id = ?', [paid, paidFull, id]);
        await conn.commit();
        return { paidAmount: paid, isPaidFull: !!paidFull };
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
}

Contract.addPayment = (cpId, id, p, createdBy) =>
    withPayments(cpId, id, async conn => {
        await conn.query('INSERT INTO wk_contract_payment (cp_id, contract_id, paid_on, amount, kind, payer, account, memo, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
            cpId,
            id,
            p.paidOn,
            p.amount,
            p.kind,
            p.payer,
            p.account,
            p.memo,
            createdBy,
        ]);
        return true;
    });

Contract.removePayment = (cpId, id, paymentId) =>
    withPayments(cpId, id, async conn => {
        const [r] = await conn.query('DELETE FROM wk_contract_payment WHERE cp_id = ? AND contract_id = ? AND id = ?', [cpId, id, paymentId]);
        return r.affectedRows > 0;
    });

// 개인결제 연결(시안 05-7)
Contract.setPayProduct = (cpId, id, productId) => pool.query('UPDATE wk_contract SET pay_product_id = ? WHERE cp_id = ? AND id = ?', [productId, cpId, id]);
