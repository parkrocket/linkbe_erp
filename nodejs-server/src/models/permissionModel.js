const pool = require('../config/dbPromise');
const { ctx } = require('../utils/requestContext');

// 권한 묶음 — 저장은 lk_perm_group(묶음)·lk_user_perm_group(사람↔묶음), 개별 조정은 lk_user.perm_override
// 모든 조회·변경은 회사(cp_id) 범위. 상태 코드 오류는 { status } 를 붙여 throw(컨트롤러가 그대로 응답)
const Permission = {};
const err = (status, message) => Object.assign(new Error(message), { status });
const parse = v => (typeof v === 'string' ? JSON.parse(v) : v);

// 이 사람이 받은 묶음들의 메뉴 값(직원(기본)은 연결 없이 모두) — requireAuth가 매 요청 사용
Permission.groupsFor = async (mbNo, cpId) => {
    const [rows] = await pool.query(
        "SELECT perms FROM lk_perm_group WHERE cp_id = ? AND (kind = 'base' OR (kind = 'custom' AND id IN (SELECT group_id FROM lk_user_perm_group WHERE mb_no = ?)))",
        [cpId, mbNo],
    );
    return rows.map(r => r.perms);
};

// ── 묶음 ──
// 목록 — 쓰는 사람 이름(custom: 연결, base: 승인 직원 전체 수, super: 승인 관리자)
Permission.listGroups = async cpId => {
    const [groups] = await pool.query('SELECT id, name, kind, perms, UNIX_TIMESTAMP(updated_at) AS updated_sec FROM lk_perm_group WHERE cp_id = ? ORDER BY sort_order, id', [cpId]);
    const [links] = await pool.query(
        "SELECT l.group_id, u.user_name FROM lk_user_perm_group l JOIN lk_user u ON u.mb_no = l.mb_no WHERE u.cp_id = ? AND u.user_status <> 'rejected' ORDER BY u.user_name",
        [cpId],
    );
    const [approved] = await pool.query("SELECT user_name, user_role FROM lk_user WHERE cp_id = ? AND user_status = 'approved' ORDER BY user_name", [cpId]);
    return groups.map(g => {
        const members =
            g.kind === 'base' ? approved.map(u => u.user_name) : g.kind === 'super' ? approved.filter(u => u.user_role === 'admin').map(u => u.user_name) : links.filter(l => l.group_id === g.id).map(l => l.user_name);
        return { id: g.id, name: g.name, kind: g.kind, perms: parse(g.perms), members, count: members.length, updatedAt: String(g.updated_sec) };
    });
};

// 그 메뉴를 보기 이상 주는 묶음 이름(권한 없음 화면 안내용)
Permission.groupNamesFor = async (cpId, menu) => {
    const [rows] = await pool.query("SELECT name, perms FROM lk_perm_group WHERE cp_id = ? AND kind = 'custom' ORDER BY sort_order, id", [cpId]);
    return rows.filter(r => ['view', 'edit'].includes(parse(r.perms)?.[menu])).map(r => r.name);
};

async function withTx(fn) {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const out = await fn(conn);
        await conn.commit();
        return out;
    } catch (e) {
        await conn.rollback();
        throw e;
    } finally {
        conn.release();
    }
}

const log = (conn, cpId, actorNo, type, id, summary, before, after) =>
    conn.query('INSERT INTO lk_perm_log (cp_id, actor_mb_no, target_type, target_id, summary, before_json, after_json, ip, ua) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
        cpId,
        actorNo,
        type,
        id,
        summary.slice(0, 300),
        before == null ? null : JSON.stringify(before),
        after == null ? null : JSON.stringify(after),
        ctx().ip, // 접속 위치(변경 기록)
        ctx().ua,
    ]);

Permission.createGroup = (cpId, actorNo, { name, perms }) =>
    withTx(async conn => {
        const [[top]] = await conn.query('SELECT COALESCE(MAX(sort_order), 0) AS n FROM lk_perm_group WHERE cp_id = ? AND sort_order < 99', [cpId]);
        const [r] = await conn.query("INSERT INTO lk_perm_group (cp_id, name, kind, perms, sort_order) VALUES (?, ?, 'custom', ?, ?)", [cpId, name, JSON.stringify(perms), Number(top.n) + 1]);
        await log(conn, cpId, actorNo, 'group', r.insertId, `묶음 '${name}' 만듦`, null, { name, perms });
        return r.insertId;
    });

// 이름·메뉴 바꾸기 — 화면을 열 때 updatedAt과 다르면 409. base는 메뉴만, super는 못 고침
Permission.updateGroup = (cpId, actorNo, id, { name, perms, updatedAt }) =>
    withTx(async conn => {
        const [[g]] = await conn.query('SELECT id, name, kind, perms, UNIX_TIMESTAMP(updated_at) AS updated_sec FROM lk_perm_group WHERE cp_id = ? AND id = ? FOR UPDATE', [cpId, id]);
        if (!g) throw err(404, 'Not found');
        if (g.kind === 'super' || (g.kind === 'base' && name !== undefined && name !== g.name)) throw err(400, 'Fixed group');
        if (String(g.updated_sec) !== String(updatedAt)) throw err(409, 'Permission changed');
        const next = { name: name ?? g.name, perms: perms ?? parse(g.perms) };
        await conn.query('UPDATE lk_perm_group SET name = ?, perms = ?, updated_at = GREATEST(NOW(), updated_at + INTERVAL 1 SECOND) WHERE id = ?', [next.name, JSON.stringify(next.perms), id]);
        await log(conn, cpId, actorNo, 'group', id, `묶음 '${next.name}' 바꿈`, { name: g.name, perms: parse(g.perms) }, next);
        return next;
    });

Permission.deleteGroup = (cpId, actorNo, id) =>
    withTx(async conn => {
        const [[g]] = await conn.query('SELECT id, name, kind, perms FROM lk_perm_group WHERE cp_id = ? AND id = ? FOR UPDATE', [cpId, id]);
        if (!g) throw err(404, 'Not found');
        if (g.kind !== 'custom') throw err(400, 'Fixed group');
        const [[used]] = await conn.query('SELECT COUNT(*) AS n FROM lk_user_perm_group WHERE group_id = ?', [id]);
        if (Number(used.n) > 0) throw err(409, 'In use');
        await conn.query('DELETE FROM lk_perm_group WHERE id = ?', [id]);
        await log(conn, cpId, actorNo, 'group', id, `묶음 '${g.name}' 삭제`, { name: g.name, perms: parse(g.perms) }, null);
        return g.name;
    });

// ── 계정 ──
const ACCOUNT_COLS =
    'u.mb_no, u.user_id, u.user_name, u.user_role, u.user_status, u.perm_override, u.two_factor, UNIX_TIMESTAMP(u.perm_updated_at) AS updated_sec, d.name AS dept_name, (SELECT GROUP_CONCAT(l.group_id) FROM lk_user_perm_group l WHERE l.mb_no = u.mb_no) AS group_ids';
const toAccount = r => ({
    mbNo: r.mb_no,
    name: r.user_name,
    email: r.user_id,
    dept: r.dept_name ?? null,
    status: r.user_status,
    isSuper: r.user_role === 'admin',
    twoFactor: r.user_role === 'admin' || Number(r.two_factor) === 1, // 최고 관리자는 항상(2단계 인증)
    groupIds: r.group_ids ? String(r.group_ids).split(',').map(Number) : [],
    override: parse(r.perm_override) ?? {},
    updatedAt: r.updated_sec == null ? null : String(r.updated_sec),
});

// 거절은 빼고 승인 대기 → 승인 → 비활성 순
Permission.listAccounts = async cpId => {
    const [rows] = await pool.query(
        `SELECT ${ACCOUNT_COLS} FROM lk_user u LEFT JOIN lk_department d ON d.id = u.dept_id WHERE u.cp_id = ? AND u.user_status <> 'rejected' ORDER BY FIELD(u.user_status, 'pending', 'approved', 'inactive'), u.user_name`,
        [cpId],
    );
    return rows.map(toAccount);
};

Permission.getAccount = async (cpId, mbNo) => {
    const [rows] = await pool.query(`SELECT ${ACCOUNT_COLS} FROM lk_user u LEFT JOIN lk_department d ON d.id = u.dept_id WHERE u.cp_id = ? AND u.mb_no = ? AND u.user_status <> 'rejected'`, [cpId, mbNo]);
    return rows[0] ? toAccount(rows[0]) : null;
};

// 바뀐 시각은 늘 앞으로(같은 초에 두 번 저장해도 다른 값 — 동시 수정 확인이 1초 단위라서)
// 저장 — 대상 행 잠금 → updatedAt 확인 → 자기 자신·마지막 최고 관리자 보호 → 묶음 다시 연결·개별 조정·역할 → 기록
// save = { groupIds, override, isSuper, updatedAt }, summarize(before, after) → 기록 한 줄(컨트롤러가 만듦)
Permission.saveAccount = (cpId, actor, mbNo, save, summarize) =>
    withTx(async conn => {
        const [[t]] = await conn.query(
            "SELECT mb_no, user_id, user_name, user_role, user_status, perm_override, two_factor, UNIX_TIMESTAMP(perm_updated_at) AS updated_sec FROM lk_user WHERE cp_id = ? AND mb_no = ? AND user_status <> 'rejected' FOR UPDATE",
            [cpId, mbNo],
        );
        if (!t) throw err(404, 'Not found');
        if (t.user_id === actor.userId) throw err(400, 'Self');
        if (String(t.updated_sec ?? '') !== String(save.updatedAt ?? '')) throw err(409, 'Permission changed');
        if (save.isSuper && t.user_status !== 'approved') throw err(400, 'invalid');
        if (t.user_role === 'admin' && !save.isSuper && t.user_status === 'approved') {
            const [[c]] = await conn.query("SELECT COUNT(*) AS n FROM lk_user WHERE cp_id = ? AND user_role = 'admin' AND user_status = 'approved' FOR UPDATE", [cpId]);
            if (Number(c.n) <= 1) throw err(409, 'Last admin');
        }
        const ids = [...new Set(save.groupIds)];
        if (ids.length) {
            const [ok] = await conn.query("SELECT id, name FROM lk_perm_group WHERE cp_id = ? AND kind = 'custom' AND id IN (?)", [cpId, ids]);
            if (ok.length !== ids.length) throw err(400, 'invalid');
        }
        const [before] = await conn.query('SELECT group_id FROM lk_user_perm_group WHERE mb_no = ?', [mbNo]);
        await conn.query('DELETE FROM lk_user_perm_group WHERE mb_no = ?', [mbNo]);
        if (ids.length) await conn.query('INSERT INTO lk_user_perm_group (mb_no, group_id) VALUES ?', [ids.map(id => [mbNo, id])]);
        const override = Object.keys(save.override).length ? JSON.stringify(save.override) : null;
        await conn.query('UPDATE lk_user SET perm_override = ?, user_role = ?, two_factor = ?, perm_updated_at = GREATEST(NOW(), COALESCE(perm_updated_at + INTERVAL 1 SECOND, NOW())) WHERE mb_no = ?', [
            override,
            save.isSuper ? 'admin' : 'member',
            save.twoFactor ? 1 : 0,
            mbNo,
        ]);
        const b = { groupIds: before.map(r => r.group_id), override: parse(t.perm_override) ?? {}, isSuper: t.user_role === 'admin', twoFactor: Number(t.two_factor) === 1 };
        const a = { groupIds: ids, override: save.override, isSuper: !!save.isSuper, twoFactor: !!save.twoFactor };
        const summary = summarize(t.user_name, b, a);
        await log(conn, cpId, actor.mbNo, 'user', mbNo, summary, b, a);
        return summary;
    });

module.exports = Permission;
