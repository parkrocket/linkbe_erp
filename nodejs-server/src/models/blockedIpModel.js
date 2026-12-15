const pool = require('../config/dbPromise');

// 차단 IP 목록(lk_blocked_ip) — 관리 화면은 같은 회사(cp_id)가 넣은 것 + 로그인 보호 자동 차단(cp_id 0)을 보고 고침, 차단 자체는 사이트 전체에 적용
// 자동 차단은 expires_at까지만(지난 것은 목록에 안 보임)
const BlockedIp = {};

BlockedIp.list = async cpId => {
    const [rows] = await pool.query(
        `SELECT b.id, b.ip, b.reason, b.mb_no, u.user_name AS target_name, b.created_by, c.user_name AS creator_name,
                DATE_FORMAT(b.created_at, '%Y-%m-%d %H:%i') AS created_at, DATE_FORMAT(b.expires_at, '%m-%d %H:%i') AS expires_at
         FROM lk_blocked_ip b
         LEFT JOIN lk_user u ON u.mb_no = b.mb_no AND u.cp_id = b.cp_id
         LEFT JOIN lk_user c ON c.user_id = b.created_by COLLATE utf8mb4_general_ci -- 새 테이블(기본 0900_ai_ci)과 lk_user(general_ci) 정렬 규칙이 달라 명시
         WHERE b.cp_id IN (?, 0) AND (b.expires_at IS NULL OR b.expires_at > NOW()) ORDER BY b.id DESC`,
        [cpId],
    );
    return rows;
};

// 이미 있으면 ER_DUP_ENTRY (컨트롤러가 409)
BlockedIp.add = async (cpId, { ip, reason, mbNo, createdBy }) => {
    const [r] = await pool.query('INSERT INTO lk_blocked_ip (cp_id, ip, reason, mb_no, created_by) VALUES (?, ?, ?, ?, ?)', [cpId, ip, reason, mbNo, createdBy]);
    return r.insertId;
};

BlockedIp.find = async (cpId, id) => {
    const [rows] = await pool.query('SELECT id, ip FROM lk_blocked_ip WHERE cp_id IN (?, 0) AND id = ?', [cpId, id]);
    return rows[0] || null;
};

BlockedIp.remove = async (cpId, id) => {
    const [r] = await pool.query('DELETE FROM lk_blocked_ip WHERE cp_id IN (?, 0) AND id = ?', [cpId, id]);
    return r.affectedRows > 0;
};

module.exports = BlockedIp;
