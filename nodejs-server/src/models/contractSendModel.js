const pool = require('../config/dbPromise');

// 견적·계약서 보내기 기록(시안 05-4·05-6) — 보낸 문서 그대로(HTML·CSS)와 보기 링크 토큰 해시. 모든 조회는 cp_id 범위
const ContractSend = {};
ContractSend.LINK_DAYS = 30;

ContractSend.create = async (cpId, contractId, v, sentBy) => {
    const [r] = await pool.query(
        `INSERT INTO wk_contract_send (cp_id, contract_id, kind, to_email, subject, message, doc_title, doc_css, doc_html, token_hash, expires_at, sent_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW() + INTERVAL ? DAY, ?)`,
        [cpId, contractId, v.kind, v.to, v.subject, v.message, v.title, v.css, v.html, v.tokenHash, ContractSend.LINK_DAYS, sentBy],
    );
    return r.insertId;
};

// 이력 — 문서 본문·토큰은 빼고
ContractSend.list = async (cpId, contractId) => {
    const [rows] = await pool.query(
        `SELECT s.id, s.kind, s.to_email, s.subject, s.created_at, s.expires_at, s.revoked_at, s.first_viewed_at, s.view_count, u.user_name AS sent_by_name
         FROM wk_contract_send s LEFT JOIN lk_user u ON u.mb_no = s.sent_by
         WHERE s.cp_id = ? AND s.contract_id = ? ORDER BY s.id DESC LIMIT 100`,
        [cpId, contractId],
    );
    return rows;
};

ContractSend.revoke = async (cpId, contractId, id) => {
    const [r] = await pool.query('UPDATE wk_contract_send SET revoked_at = NOW() WHERE cp_id = ? AND contract_id = ? AND id = ? AND revoked_at IS NULL', [cpId, contractId, id]);
    return r.affectedRows > 0;
};

// 고객이 링크를 열 때 — 끊기지 않고 기간 안이면 문서 + 열람 기록(처음 연 시각·횟수)
ContractSend.openByToken = async tokenHash => {
    const [rows] = await pool.query(
        'SELECT id, kind, doc_title, doc_css, doc_html, expires_at FROM wk_contract_send WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > NOW()',
        [tokenHash],
    );
    if (!rows[0]) return null;
    await pool.query('UPDATE wk_contract_send SET view_count = view_count + 1, first_viewed_at = COALESCE(first_viewed_at, NOW()) WHERE id = ?', [rows[0].id]);
    return rows[0];
};

module.exports = ContractSend;
