// 웹 알림 — 저장·보이는 규칙·목록·건수·읽음 (테이블 lk_notification, lk_notification_read)
const pool = require('../config/dbPromise');

const Notification = {};
const DAYS = 30; // 목록·건수는 최근 30일
const cut = (s, n) => String(s ?? '').slice(0, n);

// 보이는 규칙 — who = { cpId, mbNo, admin, homepage, expense, workdoc } (requireAuth가 매 요청 DB에서 읽은 권한)
// 권한 없는 audience는 조건에 아예 넣지 않음
Notification.visible = who => {
    const parts = [];
    const params = [];
    if (who.admin) parts.push("(n.audience = 'admin' AND n.cp_id = ?)") && params.push(who.cpId);
    if (who.homepage) parts.push("(n.audience = 'homepage' AND n.cp_id IS NULL)");
    if (who.expense) parts.push("(n.audience = 'expense' AND n.cp_id = ?)") && params.push(who.cpId);
    if (who.workdoc) parts.push("(n.audience = 'workdoc' AND n.cp_id = ?)") && params.push(who.cpId);
    parts.push("(n.audience = 'user' AND n.target_mb_no = ?)");
    params.push(who.mbNo);
    return { sql: `(${parts.join(' OR ')}) AND n.created_at >= NOW() - INTERVAL ${DAYS} DAY`, params };
};

// 저장 — 같은 dedupeKey는 한 번만(INSERT IGNORE + UNIQUE)
Notification.add = async n => {
    await pool.query(
        'INSERT IGNORE INTO lk_notification (cp_id, audience, target_mb_no, category, title, body, href, dedupe_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [n.cpId ?? null, n.audience, n.targetMbNo ?? null, n.category, cut(n.title, 200), cut(n.body, 300), cut(n.href, 300), n.dedupeKey ?? null],
    );
};

// 목록 — 최신순 size건(+1건 더 읽어 hasMore), before = 이 id보다 이전
Notification.list = async (who, { category = null, unread = false, before = null, size = 20 } = {}) => {
    const v = Notification.visible(who);
    const conds = [v.sql];
    const params = [who.mbNo, ...v.params];
    if (category) conds.push('n.category = ?') && params.push(category);
    if (before) conds.push('n.id < ?') && params.push(before);
    if (unread) conds.push('r.mb_no IS NULL');
    const [rows] = await pool.query(
        `SELECT n.id, n.category, n.title, n.body, n.href, UNIX_TIMESTAMP(n.created_at) AS created_sec, (r.mb_no IS NOT NULL) AS \`read\`
         FROM lk_notification n LEFT JOIN lk_notification_read r ON r.notification_id = n.id AND r.mb_no = ?
         WHERE ${conds.join(' AND ')} ORDER BY n.id DESC LIMIT ${size + 1}`,
        params,
    );
    return { items: rows.slice(0, size), hasMore: rows.length > size };
};

// 안 읽은 건수(종류별)
Notification.unreadCount = async who => {
    const v = Notification.visible(who);
    const [rows] = await pool.query(
        `SELECT n.category, COUNT(*) AS n FROM lk_notification n LEFT JOIN lk_notification_read r ON r.notification_id = n.id AND r.mb_no = ?
         WHERE ${v.sql} AND r.mb_no IS NULL GROUP BY n.category`,
        [who.mbNo, ...v.params],
    );
    const byCategory = Object.fromEntries(rows.map(r => [r.category, Number(r.n)]));
    return { count: Object.values(byCategory).reduce((a, b) => a + b, 0), byCategory };
};

// 읽음 — 내게 보이는 알림만(안 보이는 id면 0건 → false). 이미 읽었으면 그대로 true
Notification.markRead = async (who, id) => {
    const v = Notification.visible(who);
    const [r] = await pool.query(
        `INSERT IGNORE INTO lk_notification_read (notification_id, mb_no)
         SELECT n.id, ? FROM lk_notification n WHERE n.id = ? AND ${v.sql}`,
        [who.mbNo, id, ...v.params],
    );
    if (r.affectedRows > 0) return true;
    // 이미 읽은 알림이면 INSERT IGNORE가 0건 — 보이는지 한 번 더 확인
    const [[seen]] = await pool.query(`SELECT n.id FROM lk_notification n WHERE n.id = ? AND ${v.sql}`, [id, ...v.params]);
    return Boolean(seen);
};

// 모두 읽음 — 보이는 안 읽은 알림 전부
Notification.markAllRead = async who => {
    const v = Notification.visible(who);
    const [r] = await pool.query(
        `INSERT IGNORE INTO lk_notification_read (notification_id, mb_no)
         SELECT n.id, ? FROM lk_notification n WHERE ${v.sql}`,
        [who.mbNo, ...v.params],
    );
    return r.affectedRows;
};

// 90일 지난 알림·읽음 정리(크론)
Notification.purge = async (days = 90) => {
    await pool.query(`DELETE r FROM lk_notification_read r JOIN lk_notification n ON n.id = r.notification_id WHERE n.created_at < NOW() - INTERVAL ${Number(days)} DAY`);
    const [r] = await pool.query(`DELETE FROM lk_notification WHERE created_at < NOW() - INTERVAL ${Number(days)} DAY`);
    return r.affectedRows;
};

module.exports = Notification;
