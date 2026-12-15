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

module.exports = Audit;
