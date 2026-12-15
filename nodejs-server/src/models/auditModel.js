const pool = require('../config/dbPromise');
const { ctx } = require('../utils/requestContext');

// 변경 기록(계정·권한 › 변경 기록, 피그마 36) — 기존 기록 표 3개 + 로그인 보안 기록(lk_security_log)
const Audit = {};

// 로그인 보안 사건(자동 IP 차단·2단계 인증 잠금) 기록 — cpId NULL = 회사 공통. throw 없음(보호 기능이 기록 실패로 멈추지 않게)
Audit.securityLog = async (kind, { cpId = null, mbNo = null, summary }) => {
    try {
        const { ip, ua } = ctx();
        await pool.query('INSERT INTO lk_security_log (cp_id, mb_no, kind, summary, ip, ua) VALUES (?, ?, ?, ?, ?, ?)', [cpId, mbNo, kind, String(summary).slice(0, 300), ip, ua]);
    } catch (e) {
        console.error('security log failed:', e.message);
    }
};



// ── 목록 ── 종류마다 따로 읽어 합친 뒤 최신순 300건(넘으면 truncated)
const LIMIT = 300;
const KINDS = ['perm', 'group', 'secret', 'client', 'balance', 'leave', 'grant', 'security'];
const TARGET = { secret: '비밀번호', memo: '메모', admin_pw: '관리자 비밀번호', db_pw: 'DB 비밀번호', legacy: '예전 메모', key: '암호화 키', file: '첨부', client: '업체', credential: '항목' };
const ACTION = { view: '열람', copy: '복사', download: '내려받기', create: '추가', update: '수정', delete: '삭제' };
const num = v => (v === null || v === undefined ? null : Number(v));

// 접속정보 기록 한 줄 — '거래처 업체명 · 항목 이름 비밀번호 열람'(지운 업체·항목은 '(삭제됨)')
function credentialText(r) {
    if (r.target === 'key') return `암호화 키 ${ACTION[r.action] ?? r.action}`;
    const client = r.client_name ?? '(삭제됨)';
    const item = r.credential_id ? ` · ${r.credential_label || '(삭제됨)'}` : r.file_id ? ` · ${r.file_name || '(삭제된 첨부)'}` : '';
    const what = ['client', 'credential', 'file'].includes(r.target) && !['view', 'copy', 'download'].includes(r.action) ? '' : ` ${TARGET[r.target] ?? r.target}`;
    return `거래처 ${client}${item}${what} ${ACTION[r.action] ?? r.action}`;
}

// 연차 장부 한 줄 — '대상 · 메모 (연차 2 → 1.5)'
function balanceText(r) {
    const parts = [];
    if (num(r.stip_before) !== num(r.stip_after)) parts.push(`연차 ${num(r.stip_before) ?? '-'} → ${num(r.stip_after) ?? '-'}`);
    if (num(r.vaca_before) !== num(r.vaca_after)) parts.push(`휴가 ${num(r.vaca_before) ?? '-'} → ${num(r.vaca_after) ?? '-'}`);
    return `${r.target_name ?? '(삭제됨)'} · ${r.memo}${parts.length ? ` (${parts.join(', ')})` : ''}`;
}

const item = (r, kind, text, actorName) => ({ at: Number(r.at_sec), kind, actor: actorName, text, where: r.ip ? `${r.ip}${r.ua ? ` · ${r.ua}` : ''}` : null, id: `${kind}:${r.id}` });

Audit.list = async (cpId, { kinds = KINDS, actor = null, days = 30 } = {}) => {
    const want = k => kinds.includes(k);
    const since = 'NOW() - INTERVAL ? DAY';
    const by = (col, p) => (actor ? [` AND ${col} = ?`, [...p, actor]] : ['', p]);
    const out = [];
    const q = async (sql, params) => (await pool.query(`${sql} ORDER BY at_sec DESC LIMIT ${LIMIT + 1}`, params))[0];

    if (want('perm') || want('group')) {
        const types = [want('perm') && 'user', want('group') && 'group'].filter(Boolean);
        const [and, p] = by('l.actor_mb_no', [cpId, types, days]);
        for (const r of await q(
            `SELECT l.id, UNIX_TIMESTAMP(l.created_at) AS at_sec, l.target_type, l.summary, l.ip, l.ua, a.user_name AS actor_name
             FROM lk_perm_log l LEFT JOIN lk_user a ON a.mb_no = l.actor_mb_no WHERE l.cp_id = ? AND l.target_type IN (?) AND l.created_at >= ${since}${and}`,
            p,
        ))
            out.push(item(r, r.target_type === 'user' ? 'perm' : 'group', r.summary, r.actor_name ?? '(삭제됨)'));
    }
    if (want('secret') || want('client')) {
        const reads = ['view', 'copy', 'download'];
        const cond = want('secret') && want('client') ? '' : want('secret') ? ' AND l.action IN (?)' : ' AND l.action NOT IN (?)';
        const [and, p] = by('l.actor_no', [cpId, days, ...(cond ? [reads] : [])]);
        for (const r of await q(
            `SELECT l.id, UNIX_TIMESTAMP(l.created_at) AS at_sec, l.target, l.action, l.credential_id, l.file_id, l.actor_name, l.ip, l.ua,
                c.name AS client_name, cr.label AS credential_label, f.original_name AS file_name
             FROM wk_credential_log l LEFT JOIN wk_client c ON c.id = l.client_id LEFT JOIN wk_client_credential cr ON cr.id = l.credential_id LEFT JOIN wk_file f ON f.id = l.file_id
             WHERE l.cp_id = ? AND l.created_at >= ${since}${cond}${and}`,
            p,
        ))
            out.push(item(r, reads.includes(r.action) ? 'secret' : 'client', credentialText(r), r.actor_name || '(이름 없음)'));
    }
    if (want('balance') || want('leave') || want('grant')) {
        const k = [want('balance') && 'admin', want('leave') && 'apply', want('leave') && 'cancel', want('grant') && 'grant'].filter(Boolean);
        const [and, p] = by('l.actor_mb_no', [cpId, k, days]);
        for (const r of await q(
            `SELECT l.id, UNIX_TIMESTAMP(l.created_at) AS at_sec, l.kind, l.actor_mb_no, l.stip_before, l.stip_after, l.vaca_before, l.vaca_after, l.memo, l.ip, l.ua,
                a.user_name AS actor_name, t.user_name AS target_name
             FROM lk_balance_log l LEFT JOIN lk_user a ON a.mb_no = l.actor_mb_no LEFT JOIN lk_user t ON t.mb_no = l.mb_no
             WHERE l.cp_id = ? AND l.kind IN (?) AND l.created_at >= ${since}${and}`,
            p,
        ))
            out.push(item(r, r.kind === 'admin' ? 'balance' : r.kind === 'grant' ? 'grant' : 'leave', balanceText(r), Number(r.actor_mb_no) === 0 ? '시스템' : (r.actor_name ?? '(삭제됨)')));
    }
    if (want('security')) {
        const [and, p] = by('l.mb_no', [cpId, days]);
        for (const r of await q(
            `SELECT l.id, UNIX_TIMESTAMP(l.created_at) AS at_sec, l.kind, l.summary, l.ip, l.ua, u.user_name AS actor_name
             FROM lk_security_log l LEFT JOIN lk_user u ON u.mb_no = l.mb_no WHERE (l.cp_id = ? OR l.cp_id IS NULL) AND l.created_at >= ${since}${and}`,
            p,
        ))
            out.push(item(r, 'security', r.summary, r.actor_name ?? '시스템'));
    }
    out.sort((a, b) => b.at - a.at);
    return { items: out.slice(0, LIMIT).map(x => ({ ...x, at: new Date(x.at * 1000).toISOString() })), truncated: out.length > LIMIT };
};
Audit.KINDS = KINDS;
module.exports = Audit;
