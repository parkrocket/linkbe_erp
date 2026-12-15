const pool = require('../config/dbPromise');

// 권한 묶음 — 저장은 lk_perm_group(묶음)·lk_user_perm_group(사람↔묶음), 개별 조정은 lk_user.perm_override
const Permission = {};

// 이 사람이 받은 묶음들의 메뉴 값(직원(기본)은 연결 없이 모두) — requireAuth가 매 요청 사용
Permission.groupsFor = async (mbNo, cpId) => {
    const [rows] = await pool.query(
        "SELECT perms FROM lk_perm_group WHERE cp_id = ? AND (kind = 'base' OR (kind = 'custom' AND id IN (SELECT group_id FROM lk_user_perm_group WHERE mb_no = ?)))",
        [cpId, mbNo],
    );
    return rows.map(r => r.perms);
};

module.exports = Permission;
