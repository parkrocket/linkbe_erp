// 채용 — 공고(hp_job)·지원자(hp_applicant)·지원 서류(hp_file owner_type 'applicant', 비공개)
const pool = require('../config/dbPromise');
const Homepage = require('./homepageModel');

const Recruit = {};
const DATE = col => `DATE_FORMAT(${col}, '%Y-%m-%d')`;
const JOB_COLUMNS = `id, title, job_group, career, employment_type, duties, requirements, preferred, conditions, period_type, ${DATE('deadline')} AS deadline,
    auto_close, stages, want_portfolio, want_intro, notify_email, status, sort_order, ${DATE('published_at')} AS published_at, updated_at`;
const toRow = v => [
    v.title, v.jobGroup, v.career, v.employmentType, v.duties, v.requirements, v.preferred, v.conditions,
    v.periodType, v.deadline, v.autoClose ? 1 : 0, v.stages.join(','), v.wantPortfolio ? 1 : 0, v.wantIntro ? 1 : 0, v.notifyEmail,
];

// ── 공고 ──
// 목록(관리) — 지원자 수·서류 검토 대기 수 포함, 화면 순서(sort_order) → 최신
Recruit.listJobs = async () => {
    const [rows] = await pool.query(
        `SELECT ${JOB_COLUMNS},
            (SELECT COUNT(*) FROM hp_applicant a WHERE a.job_id = j.id) AS applicant_count,
            (SELECT COUNT(*) FROM hp_applicant a WHERE a.job_id = j.id AND a.stage = 'review') AS review_count
         FROM hp_job j ORDER BY j.sort_order, j.id DESC`,
    );
    return rows;
};

Recruit.getJob = async id => {
    const [rows] = await pool.query(`SELECT ${JOB_COLUMNS} FROM hp_job WHERE id = ?`, [id]);
    return rows[0];
};

// 저장 — publish면 모집 중으로(처음 게시할 때 게시일), 아니면 지금 상태 유지(새 공고는 임시저장)
Recruit.saveJob = async (id, v, publish) => {
    if (!id) {
        // 새 공고는 목록 맨 위(가장 작은 순서 - 1). INSERT 안에서 같은 표를 읽으면 MySQL이 막아서 먼저 조회
        const [[{ top }]] = await pool.query('SELECT COALESCE(MIN(sort_order), 0) - 1 AS top FROM hp_job');
        const [r] = await pool.query(
            `INSERT INTO hp_job (title, job_group, career, employment_type, duties, requirements, preferred, conditions, period_type, deadline, auto_close, stages,
                want_portfolio, want_intro, notify_email, status, published_at, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, IF(? = 'open', NOW(), NULL), ?)`,
            [...toRow(v), publish ? 'open' : 'draft', publish ? 'open' : 'draft', Number(top)],
        );
        return r.insertId;
    }
    const [r] = await pool.query(
        `UPDATE hp_job SET title = ?, job_group = ?, career = ?, employment_type = ?, duties = ?, requirements = ?, preferred = ?, conditions = ?, period_type = ?,
            deadline = ?, auto_close = ?, stages = ?, want_portfolio = ?, want_intro = ?, notify_email = ?
            ${publish ? ", status = 'open', published_at = COALESCE(published_at, NOW())" : ''}
         WHERE id = ?`,
        [...toRow(v), id],
    );
    return r.affectedRows ? id : null;
};

// 여러 공고 상태 바꾸기(마감·다시 열기) — 다시 열면 처음 게시라면 게시일
Recruit.setStatus = async (ids, status) => {
    const [r] = await pool.query(
        `UPDATE hp_job SET status = ?${status === 'open' ? ', published_at = COALESCE(published_at, NOW())' : ''} WHERE id IN (?)`,
        [status, ids],
    );
    return r.affectedRows;
};

// 순서 — 받은 순서대로 0,1,2…
Recruit.reorder = async ids => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        for (const [i, id] of ids.entries()) await conn.query('UPDATE hp_job SET sort_order = ? WHERE id = ?', [i, id]);
        await conn.commit();
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

// 삭제 — 지원자가 있으면 거절(마감만 가능)
Recruit.deleteJob = async id => {
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM hp_applicant WHERE job_id = ?', [id]);
    if (Number(n) > 0) return 'has_applicants';
    const [r] = await pool.query('DELETE FROM hp_job WHERE id = ?', [id]);
    return r.affectedRows ? 'ok' : 'not_found';
};

// 공개(linkbe.kr) — 모집 중이고 상시 또는 마감일이 오늘(KST) 이후
const OPEN = "status = 'open' AND (period_type = 'always' OR deadline >= ?)";
Recruit.publicJobs = async today => {
    const [rows] = await pool.query(
        `SELECT id, title, job_group, career, employment_type, period_type, ${DATE('deadline')} AS deadline FROM hp_job WHERE ${OPEN} ORDER BY sort_order, id DESC`,
        [today],
    );
    return rows;
};
Recruit.publicJob = async (id, today) => {
    const [rows] = await pool.query(`SELECT ${JOB_COLUMNS} FROM hp_job WHERE id = ? AND ${OPEN}`, [id, today]);
    return rows[0];
};

// 마감일 지난 공고 자동 마감(크론)
Recruit.closeExpired = async today => {
    const [r] = await pool.query("UPDATE hp_job SET status = 'closed' WHERE status = 'open' AND period_type = 'deadline' AND auto_close = 1 AND deadline < ?", [today]);
    return r.affectedRows;
};

// ── 지원자 ──
// 지원 저장 — 지원자와 서류를 한 트랜잭션에(실패하면 호출한 쪽이 써 둔 파일을 지움)
Recruit.createApplicationWithFiles = async (a, files) => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [r] = await conn.query(
            'INSERT INTO hp_applicant (job_id, interest, name, email, phone, career_note, intro, portfolio_url, pool_agree, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [a.jobId, a.interest ?? null, a.name, a.email, a.phone, a.careerNote, a.intro, a.portfolioUrl, a.poolAgree ? 1 : 0, a.ip],
        );
        for (const f of files) await Homepage.insertFile({ ownerType: 'applicant', ownerId: r.insertId, visibility: 'private', ...f }, conn);
        await conn.commit();
        return r.insertId;
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

// 같은 IP의 최근 지원 수(스팸 방지)
Recruit.countRecentByIp = async (ip, minutes) => {
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM hp_applicant WHERE ip = ? AND created_at >= NOW() - INTERVAL ? MINUTE', [ip, minutes]);
    return Number(n);
};

// 공고별 지원자(카드용 — 연락처 없음). jobId null = 인재풀(공고 없이 등록)
Recruit.listApplicants = async jobId => {
    const [rows] = await pool.query(
        `SELECT a.id, a.name, a.career_note, a.stage, UNIX_TIMESTAMP(a.created_at) AS created_sec,
            (SELECT COUNT(*) FROM hp_file f WHERE f.owner_type = 'applicant' AND f.owner_id = a.id) AS file_count
         FROM hp_applicant a WHERE ${jobId === null ? 'a.job_id IS NULL' : 'a.job_id = ?'} ORDER BY a.id DESC`,
        jobId === null ? [] : [jobId],
    );
    return rows;
};

Recruit.getApplicant = async id => {
    const [rows] = await pool.query(
        `SELECT id, job_id, interest, name, email, phone, career_note, intro, portfolio_url, pool_agree, stage, admin_memo, UNIX_TIMESTAMP(created_at) AS created_sec FROM hp_applicant WHERE id = ?`,
        [id],
    );
    if (!rows[0]) return null;
    return { ...rows[0], files: await Homepage.listFiles('applicant', id) };
};

// 단계 옮기기 — 화면이 본 단계(from)와 DB가 같을 때만(동시에 옮기면 늦은 쪽 실패)
Recruit.moveStage = async (id, from, to) => {
    const [r] = await pool.query('UPDATE hp_applicant SET stage = ?, stage_changed_at = NOW() WHERE id = ? AND stage = ?', [to, id, from]);
    return r.affectedRows === 1;
};

Recruit.saveMemo = async (id, memo) => {
    const [r] = await pool.query('UPDATE hp_applicant SET admin_memo = ? WHERE id = ?', [memo || null, id]);
    return r.affectedRows === 1;
};

// 지원자 삭제 — 서류 행도 같이, 지울 파일 이름을 돌려줌(파일은 커밋 뒤 호출한 쪽이 삭제). 없으면 null
Recruit.deleteApplicant = async id => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [files] = await conn.query("SELECT stored_name FROM hp_file WHERE owner_type = 'applicant' AND owner_id = ?", [id]);
        await conn.query("DELETE FROM hp_file WHERE owner_type = 'applicant' AND owner_id = ?", [id]);
        const [r] = await conn.query('DELETE FROM hp_applicant WHERE id = ?', [id]);
        await conn.commit();
        return r.affectedRows ? files.map(f => f.stored_name) : null;
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

// 사이드바 배지 — 서류 검토 대기
Recruit.reviewCount = async () => {
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM hp_applicant WHERE stage = 'review'");
    return Number(n);
};

module.exports = Recruit;
