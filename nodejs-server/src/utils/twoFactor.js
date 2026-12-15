// 2단계 인증 — 비밀번호 다음에 본인 Slack DM으로 보낸 6자리 번호 확인(시안 41은 문자지만 발송 업체 계약 전 — 사용자 결정 Slack)
// 설계: docs/superpowers/specs/2026-12-15-two-factor-design.md
// 번호 원문은 DM에만 — DB는 sha256(챌린지 id + 번호), 응답·로그에 없음
const crypto = require('crypto');
const pool = require('../config/dbPromise');
const rateLimit = require('./rateLimit');
const slack = require('./slack'); // 호출 시점 참조(점검에서 가짜 교체)
const slackDm = require('./slackDm');
const { escapeSlack } = require('./slackEscape');
const Audit = require('../models/auditModel');

const TTL_SEC = 180; // 번호 유효 3분
const MAX_TRIES = 5; // 5번 틀리면
const LOCK_MS = 10 * 60000; // 10분 잠금
const RESEND_GAP_SEC = 30;
const MAX_RESENDS = 5;
const TRUST_DAYS = 30; // 이 기기 30일 묻지 않기
const ID_RULE = /^[A-Za-z0-9_-]{43}$/;
const DEVICE_RULE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const emailKey = e => String(e ?? '').trim().toLowerCase();
const lockKey = email => `2fa:lock:${emailKey(email)}`;
const hashCode = (id, code) => crypto.createHash('sha256').update(`${id}:${code}`).digest('hex');
const newCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const dmText = code => `🔐 hibye 로그인 인증번호 ${code} (3분 안에 입력). 본인이 아니면 무시하고 비밀번호를 바꿔 주세요.`;

// 대상: 최고 관리자는 항상, 그 밖은 계정·권한에서 켠 사람(lk_user.two_factor)
const required = user => user.user_role === 'admin' || Number(user.two_factor) === 1;

// 번호 5번 틀린 계정 — 10분 동안 로그인 거절(로그인 화면 'Too many attempts')
const isLocked = email => rateLimit.isBlocked(lockKey(email), 1, LOCK_MS);

const deviceIdOf = req => {
    const m = String(req.headers?.cookie ?? '').match(/(?:^|;\s*)hb_device=([^;]*)/);
    const id = m ? decodeURIComponent(m[1]) : '';
    return DEVICE_RULE.test(id) ? id : '';
};

// 이 기기를 믿기로 했는지 — 그 계정의 기기 기록 + 기한 안 + 비밀번호를 바꾼 뒤에 믿은 것
async function isTrusted(req, user) {
    const id = deviceIdOf(req);
    if (!id) return false;
    const pwSec = user.pw_changed_at ? Math.floor(new Date(user.pw_changed_at).getTime() / 1000) : 0;
    const [rows] = await pool.query(
        `SELECT 1 AS ok FROM lk_login_device WHERE mb_no = ? AND device_id = ? AND trusted_until > NOW() AND UNIX_TIMESTAMP(trusted_until - INTERVAL ${TRUST_DAYS} DAY) >= ?`,
        [user.mb_no, id, pwSec],
    );
    return rows.length > 0;
}

// 번호 확인 성공 뒤 '30일 묻지 않기' — 기기 기록은 checkDevice가 먼저 만듦
const trust = (mbNo, deviceId) =>
    deviceId ? pool.query(`UPDATE lk_login_device SET trusted_until = NOW() + INTERVAL ${TRUST_DAYS} DAY WHERE mb_no = ? AND device_id = ?`, [mbNo, deviceId]) : null;

// 시작 — 같은 계정의 이전 챌린지·하루 지난 것 정리 → 저장 → DM. DM 실패면 지우고 ok:false
async function start(user, remember) {
    await pool.query('DELETE FROM lk_login_challenge WHERE mb_no = ? OR created_at < NOW() - INTERVAL 1 DAY', [user.mb_no]);
    const id = crypto.randomBytes(32).toString('base64url');
    const code = newCode();
    await pool.query(`INSERT INTO lk_login_challenge (id, mb_no, code_hash, remember, expires_at) VALUES (?, ?, ?, ?, NOW() + INTERVAL ${TTL_SEC} SECOND)`, [
        id,
        user.mb_no,
        hashCode(id, code),
        remember ? 1 : 0,
    ]);
    if (await slackDm.sendDm(user.user_id, dmText(code))) return { ok: true, challenge: id };
    await pool.query('DELETE FROM lk_login_challenge WHERE id = ?', [id]);
    return { ok: false };
}

const load = async id => {
    const [rows] = await pool.query(
        `SELECT c.id, c.mb_no, c.code_hash, c.remember, c.attempts, c.resend_count, c.expires_at > NOW() AS alive, TIMESTAMPDIFF(SECOND, c.last_sent_at, NOW()) AS since,
            u.user_id, u.user_name, u.cp_id
         FROM lk_login_challenge c JOIN lk_user u ON u.mb_no = c.mb_no WHERE c.id = ?`,
        [id],
    );
    return rows[0] ?? null;
};

// 확인 — 맞으면 챌린지 삭제(한 번만) 후 { ok, userId, remember }. 틀리면 남은 횟수, 5번째면 잠금
async function verify({ challenge, code }) {
    if (typeof challenge !== 'string' || !ID_RULE.test(challenge)) return { ok: false, error: 'Code expired' };
    const row = await load(challenge);
    if (!row || !Number(row.alive)) return { ok: false, error: 'Code expired' };
    const given = Buffer.from(hashCode(challenge, /^\d{6}$/.test(String(code ?? '')) ? code : 'x'), 'hex');
    if (crypto.timingSafeEqual(given, Buffer.from(row.code_hash, 'hex'))) {
        await pool.query('DELETE FROM lk_login_challenge WHERE id = ?', [challenge]);
        return { ok: true, userId: row.user_id, remember: Number(row.remember) === 1 };
    }
    // 챌린지 안 횟수 + 계정 단위 10분 합계(다시 로그인해 새 챌린지로 피해 가지 못하게) 중 큰 값
    const failKey = `2fa:fail:${emailKey(row.user_id)}`;
    rateLimit.hit(failKey, Infinity, LOCK_MS);
    const acctFails = rateLimit.count(failKey, LOCK_MS);
    const tries = Math.max(Number(row.attempts) + 1, acctFails);
    if (tries >= MAX_TRIES) {
        rateLimit.clear(failKey);
        await pool.query('DELETE FROM lk_login_challenge WHERE id = ?', [challenge]);
        rateLimit.hit(lockKey(row.user_id), 1, LOCK_MS);
        await Audit.securityLog('2fa_lock', { cpId: row.cp_id ?? null, mbNo: row.mb_no, summary: `${row.user_name} — 2단계 인증 번호 ${MAX_TRIES}번 틀림, 10분 잠금` });
        await slack.sendSlackMessage('#hibye-관리', `🔐 ${escapeSlack(row.user_name)}님 계정 2단계 인증 번호가 ${MAX_TRIES}번 틀려 10분 동안 로그인을 막았어요`).catch(() => {});
        return { ok: false, error: 'Too many attempts' };
    }
    await pool.query('UPDATE lk_login_challenge SET attempts = attempts + 1 WHERE id = ?', [challenge]);
    return { ok: false, error: 'Invalid code', left: MAX_TRIES - tries };
}

// 다시 받기 — 30초 간격·최대 5번, 새 번호·새 3분(틀린 횟수는 유지)
async function resend(challenge) {
    if (typeof challenge !== 'string' || !ID_RULE.test(challenge)) return { ok: false, error: 'Code expired' };
    const row = await load(challenge);
    if (!row) return { ok: false, error: 'Code expired' };
    if (Number(row.since) < RESEND_GAP_SEC) return { ok: false, error: 'Too soon' };
    if (Number(row.resend_count) >= MAX_RESENDS) return { ok: false, error: 'Too many resends' };
    const code = newCode();
    await pool.query(
        `UPDATE lk_login_challenge SET code_hash = ?, expires_at = NOW() + INTERVAL ${TTL_SEC} SECOND, resend_count = resend_count + 1, last_sent_at = NOW() WHERE id = ?`,
        [hashCode(challenge, code), challenge],
    );
    return (await slackDm.sendDm(row.user_id, dmText(code))) ? { ok: true } : { ok: false, error: 'Two factor unavailable' };
}

module.exports = { required, isLocked, isTrusted, trust, start, verify, resend, hashCode, deviceIdOf, TTL_SEC };
