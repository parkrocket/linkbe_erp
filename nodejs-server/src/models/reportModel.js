const crypto = require('crypto');
const pool = require('../config/dbPromise');
const Holiday = require('./holidayModel');
const { addBusinessDays, kstToday } = require('../utils/businessDays');

// 개선안 리포트(hp_report) — 시안 15-4 신청 목록 · 15-5 작성·발송
const Report = {};

const DEADLINE_DAYS = 5; // 발송 마감 = 신청일 + 영업일 5일(시안). 나중에 사이트 설정 34-2로
// 상태(사용자 결정 12-17 — 목록 탭과 같은 3단계): active 처리 중 · sent 발송 완료 · consulted 상담 연결
// 예전 값(received·diagnosing·writing·review = 처리 중, done = 상담 연결)은 DB를 고치지 않고 읽을 때 맞춤(normStatus)
const STATUSES = ['active', 'sent', 'consulted'];
Report.STATUSES = STATUSES;
const LEGACY = { received: 'active', diagnosing: 'active', writing: 'active', review: 'active', done: 'consulted' };
const normStatus = s => LEGACY[s] ?? s;
Report.normStatus = normStatus;
const norm = row => row && { ...row, status: normStatus(row.status) };

const LIST_COLUMNS = `r.id, r.code, r.site_url, r.host, r.company, r.name, r.marketing, r.status, r.assignee, r.reviewer,
    DATE_FORMAT(r.deadline, '%Y-%m-%d') AS deadline, r.sent_at, r.consulted_at, r.created_at,
    ua.user_name AS assignee_name, ur.user_name AS reviewer_name`;
const DATETIME_F = "'%Y-%m-%d %H:%i:%s'";
const DETAIL_COLUMNS = `${LIST_COLUMNS}, r.phone, r.email, r.check_json, r.draft_json, r.memo, r.view_token, DATE_FORMAT(r.updated_at, ${DATETIME_F}) AS updated_at`;
const FROM = 'FROM hp_report r LEFT JOIN lk_user ua ON ua.mb_no = r.assignee LEFT JOIN lk_user ur ON ur.mb_no = r.reviewer';

// 신청번호 LB-RPT-YYYYMMDD-NNNN(그날 몇 번째) — 같은 번호가 나면(동시 신청) 다음 번호로 다시
// deadlineDays: 사이트 설정 발송 기한(영업일, 기본 5)
Report.create = async ({ siteUrl, host, name, phone, email, marketing, check, ip, deadlineDays = DEADLINE_DAYS }) => {
    const today = kstToday();
    const year = Number(today.slice(0, 4));
    const holidays = new Set((await Holiday.list(`${year}-01-01`, `${year + 1}-12-31`)).map(h => h.date));
    const deadline = addBusinessDays(today, deadlineDays, holidays);
    const day = today.replaceAll('-', '');
    for (let attempt = 0; attempt < 5; attempt++) {
        const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM hp_report WHERE code LIKE ?', [`LB-RPT-${day}-%`]);
        const code = `LB-RPT-${day}-${String(Number(n) + 1 + attempt).padStart(4, '0')}`;
        try {
            const [r] = await pool.query(
                "INSERT INTO hp_report (code, site_url, host, name, phone, email, marketing, deadline, check_json, ip, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')",
                [code, siteUrl, host, name, phone, email, marketing ? 1 : 0, deadline, check ? JSON.stringify(check) : null, ip],
            );
            return { id: r.insertId, code, deadline };
        } catch (error) {
            if (error.code !== 'ER_DUP_ENTRY') throw error;
        }
    }
    throw new Error('report code conflict');
};

Report.countRecentByIp = async (ip, minutes) => {
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM hp_report WHERE ip = ? AND created_at >= NOW() - INTERVAL ? MINUTE', [ip, minutes]);
    return Number(n);
};

// 목록 탭(사용자 결정 12-17): 전체 · 처리 중(보내기 전, 발송 마감 가까운 순) · 발송 완료(상담 전 — 후속 연락 대상) · 상담 연결
const GROUPS = { active: ['active', 'received', 'diagnosing', 'writing', 'review'], sent: ['sent'], consulted: ['consulted', 'done'] };
Report.GROUPS = GROUPS;
// 목록 — 탭(group)·검색(사이트·회사명·신청자·신청번호)·담당자(none·번호)·마감(overdue 지남·soon 3일 안)·기간(일)
const like = q => `%${q.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
Report.list = async ({ group = null, q = '', assignee = null, deadline = null, days = null, page = 1, size = 30 } = {}) => {
    const conds = [];
    const params = [];
    if (q) {
        conds.push('(r.host LIKE ? OR r.company LIKE ? OR r.name LIKE ? OR r.code LIKE ?)');
        params.push(like(q), like(q), like(q), like(q));
    }
    if (assignee === 'none') conds.push('r.assignee IS NULL');
    else if (assignee) (conds.push('r.assignee = ?'), params.push(assignee));
    if (deadline === 'overdue') conds.push("r.status NOT IN ('sent', 'consulted', 'done') AND r.deadline < CURDATE()");
    if (deadline === 'soon') conds.push("r.status NOT IN ('sent', 'consulted', 'done') AND r.deadline BETWEEN CURDATE() AND CURDATE() + INTERVAL 3 DAY");
    if (days) (conds.push('r.created_at >= NOW() - INTERVAL ? DAY'), params.push(days));
    // 상태 탭 건수는 상태 거름만 빼고 같은 조건
    const base = conds.length ? ` WHERE ${conds.join(' AND ')}` : '';
    const only = GROUPS[group] ?? null;
    const where = only ? `${base ? `${base} AND` : ' WHERE'} r.status IN (?)` : base;
    const order = group === 'active' ? 'r.deadline ASC, r.id ASC' : 'r.id DESC';
    const [rows] = await pool.query(`SELECT ${LIST_COLUMNS} ${FROM}${where} ORDER BY ${order} LIMIT ? OFFSET ?`, [...params, ...(only ? [only] : []), size, (page - 1) * size]);
    const [[{ n }]] = await pool.query(`SELECT COUNT(*) AS n FROM hp_report r${where}`, [...params, ...(only ? [only] : [])]);
    const [counts] = await pool.query(`SELECT r.status, COUNT(*) AS n FROM hp_report r${base} GROUP BY r.status`, params);
    const byStatus = {};
    for (const c of counts) byStatus[normStatus(c.status)] = (byStatus[normStatus(c.status)] ?? 0) + Number(c.n);
    return { rows: rows.map(norm), total: Number(n), byStatus };
};

Report.find = async id => {
    const [rows] = await pool.query(`SELECT ${DETAIL_COLUMNS} ${FROM} WHERE r.id = ?`, [id]);
    return norm(rows[0]);
};

// 저장 — 화면이 연 때의 updated_at과 다르면(다른 사람이 먼저 저장) 거절(호출부가 409)
const FIELDS = { status: 'status', assignee: 'assignee', reviewer: 'reviewer', company: 'company', memo: 'memo', draft: 'draft_json', check: 'check_json' };
Report.update = async (id, patch, expectedUpdatedAt = null) => {
    const sets = [];
    const params = [];
    for (const [k, col] of Object.entries(FIELDS)) {
        if (!(k in patch)) continue;
        sets.push(`${col} = ?`);
        params.push(k === 'draft' || k === 'check' ? (patch[k] ? JSON.stringify(patch[k]) : null) : patch[k]);
    }
    if (patch.status === 'sent') sets.push('sent_at = COALESCE(sent_at, NOW())');
    if (patch.status === 'consulted') sets.push('consulted_at = COALESCE(consulted_at, NOW())');
    if (!sets.length) return true;
    const guard = expectedUpdatedAt ? ` AND DATE_FORMAT(updated_at, ${DATETIME_F}) = ?` : '';
    const [r] = await pool.query(`UPDATE hp_report SET ${sets.join(', ')} WHERE id = ?${guard}`, [...params, id, ...(expectedUpdatedAt ? [expectedUpdatedAt] : [])]);
    return r.affectedRows > 0;
};

// 발송 완료 — 다시 보내면 발송 시각만 새로(상담 연결 상태는 그대로)
Report.markSent = async id => {
    await pool.query("UPDATE hp_report SET status = IF(status IN ('consulted', 'done'), 'consulted', 'sent'), sent_at = NOW() WHERE id = ?", [id]);
};

// 리포트·메일 연락처용 담당자(담당자 연락처 표시일 때) — 이름·이메일(아이디)·휴대폰·직급 이름
Report.contactPerson = async mbNo => {
    if (!mbNo) return null;
    const [rows] = await pool.query("SELECT u.user_name, u.user_id, u.user_phone, p.name AS position FROM lk_user u LEFT JOIN lk_position p ON p.id = u.position_id WHERE u.mb_no = ? AND u.user_status = 'approved'", [mbNo]);
    return rows[0] ?? null;
};

// 고객 보기 링크
Report.findByToken = async token => {
    const [rows] = await pool.query(`SELECT ${DETAIL_COLUMNS} ${FROM} WHERE r.view_token = ?`, [token]);
    return norm(rows[0]) ?? null;
};

// 사이드바 배지 — 처리 중(아직 안 보낸 리포트, 예전 단계 값 포함)
Report.receivedCount = async () => {
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM hp_report WHERE status IN (?)', [GROUPS.active]);
    return Number(n);
};

// 마감 하루 전 알림 — 그날이 마감인데 아직 안 보낸 리포트
Report.dueOn = async date => {
    const [rows] = await pool.query(`SELECT r.id, r.code, r.host, r.assignee, ua.user_name AS assignee_name, ua.cp_id ${FROM} WHERE r.deadline = ? AND r.status NOT IN ('sent', 'consulted', 'done') ORDER BY r.id`, [date]);
    return rows;
};

// 다음 영업일(공휴일 표 사용)
Report.nextBusinessDay = async (today = kstToday()) => {
    const year = Number(today.slice(0, 4));
    const holidays = new Set((await Holiday.list(`${year}-01-01`, `${year + 1}-12-31`)).map(h => h.date));
    return { next: addBusinessDays(today, 1, holidays), isHoliday: holidays.has(today) };
};

// 고객 보기 링크용(2단계) — 한 번 만들면 그대로
Report.ensureToken = async id => {
    const token = crypto.randomBytes(16).toString('hex');
    await pool.query('UPDATE hp_report SET view_token = COALESCE(view_token, ?) WHERE id = ?', [token, id]);
    const [[row]] = await pool.query('SELECT view_token FROM hp_report WHERE id = ?', [id]);
    return row?.view_token ?? null;
};

module.exports = Report;
