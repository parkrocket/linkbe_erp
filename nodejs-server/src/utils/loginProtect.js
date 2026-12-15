// 로그인 보호 — (1) 로그인 실패 반복 시 IP 자동 차단·계정 잠시 잠금 (2) 처음 보는 기기 로그인 알림
// 실패 횟수는 프로세스 메모리(utils/rateLimit — pm2 1개 전제). 차단은 lk_blocked_ip(expires_at) → 기존 차단 미들웨어가 막음
// 여기 함수는 모두 throw하지 않음 — 보호 기능이 실패해도 로그인 자체는 그대로
const crypto = require('crypto');
const pool = require('../config/dbPromise');
const rateLimit = require('./rateLimit');
const ipBlock = require('./ipBlock');
const slack = require('./slack'); // 호출 시점 참조(점검에서 가짜 교체)
const slackDm = require('./slackDm');
const { notify } = require('./notify');

const DEFAULTS = { autoBlock: true, maxFails: 5, windowMin: 15, blockMin: 30, newDeviceAlert: true };
const ACCOUNT_MAX = 10; // 같은 계정 실패 한도(IP를 바꿔 가며 시도하는 경우)
const DEVICE_COOKIE = 'hb_device';
const DEVICE_RULE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CACHE_MS = 60 * 1000;

let cached = null;
let cachedAt = 0;
const emailKey = e => String(e ?? '').trim().toLowerCase();

// 설정(사이트 설정 › 보안) — hp_site_setting 'login_protect', 60초 캐시, 없거나 못 읽으면 기본값
async function settings() {
    if (cached && Date.now() - cachedAt < CACHE_MS) return cached;
    try {
        const [rows] = await pool.query("SELECT value FROM hp_site_setting WHERE skey = 'login_protect'");
        const saved = rows[0] ? JSON.parse(rows[0].value) : {};
        cached = { ...DEFAULTS, ...(validate({ ...DEFAULTS, ...saved }).value ?? {}) };
    } catch (e) {
        console.error('login protect settings:', e.message);
        cached = { ...DEFAULTS };
    }
    cachedAt = Date.now();
    return cached;
}

const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
function validate(b = {}) {
    if (typeof b.autoBlock !== 'boolean') return { error: 'Invalid autoBlock' };
    if (!intIn(b.maxFails, 3, 20)) return { error: 'Invalid maxFails' };
    if (!intIn(b.windowMin, 5, 60)) return { error: 'Invalid windowMin' };
    if (!intIn(b.blockMin, 5, 1440)) return { error: 'Invalid blockMin' };
    if (typeof b.newDeviceAlert !== 'boolean') return { error: 'Invalid newDeviceAlert' };
    return { value: { autoBlock: b.autoBlock, maxFails: b.maxFails, windowMin: b.windowMin, blockMin: b.blockMin, newDeviceAlert: b.newDeviceAlert } };
}

async function isLocked(email) {
    const s = await settings();
    return rateLimit.isBlocked(`loginfail:acct:${emailKey(email)}`, ACCOUNT_MAX, s.windowMin * 60000);
}

// 실패 1회 — IP·계정 카운터 +1, IP가 한도에 닿으면 자동 차단(사무실·서버 IP 제외, 영구 차단은 그대로)
async function onFail(rawIp, email) {
    try {
        const s = await settings();
        const windowMs = s.windowMin * 60000;
        const ip = ipBlock.normalizeIp(rawIp);
        rateLimit.hit(`loginfail:acct:${emailKey(email)}`, ACCOUNT_MAX, windowMs);
        if (!ip) return;
        const key = `loginfail:ip:${ip}`;
        rateLimit.hit(key, s.maxFails, windowMs);
        if (!s.autoBlock || !rateLimit.isBlocked(key, s.maxFails, windowMs) || ipBlock.protectedIps().has(ip)) return;
        rateLimit.clear(key);
        // 만료 지난 자동 차단 정리 후 넣기 — reason을 먼저 바꿔야 expires_at 비교가 예전 값 기준
        await pool.query('DELETE FROM lk_blocked_ip WHERE expires_at IS NOT NULL AND expires_at <= NOW()');
        await pool.query(
            `INSERT INTO lk_blocked_ip (cp_id, ip, reason, mb_no, created_by, expires_at) VALUES (0, ?, '로그인 실패 반복', NULL, 'system', NOW() + INTERVAL ? MINUTE)
             ON DUPLICATE KEY UPDATE reason = IF(expires_at IS NULL, reason, VALUES(reason)), expires_at = IF(expires_at IS NULL, NULL, VALUES(expires_at))`,
            [ip, s.blockMin],
        );
        await ipBlock.invalidate();
        await slack.sendSlackMessage('#hibye-관리', `⚠️ 로그인 실패가 반복돼 IP ${ip}를 ${s.blockMin}분 동안 막았어요(사이트 설정 › 보안에서 해제 가능)`).catch(() => {});
    } catch (e) {
        console.error('login protect fail:', e.message);
    }
}

function onSuccess(rawIp, email) {
    rateLimit.clear(`loginfail:acct:${emailKey(email)}`);
    const ip = ipBlock.normalizeIp(rawIp);
    if (ip) rateLimit.clear(`loginfail:ip:${ip}`);
}

// User-Agent → '브라우저 / OS' (대략)
function deviceName(ua = '') {
    const browser = /Edg\//.test(ua) ? 'Edge' : /Whale\//.test(ua) ? 'Whale' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '브라우저';
    const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
    return os ? `${browser} / ${os}` : browser;
}
const cookieOf = (req, name) => {
    const m = String(req.headers?.cookie ?? '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
    return m ? decodeURIComponent(m[1]) : '';
};

// 로그인 성공 뒤 — 기기 쿠키(400일)로 처음 보는 기기면 본인에게 알림. 기기 기록이 하나도 없으면(첫 로그인·배포 직후) 기록만
// 돌려주는 값 = 기기 id(2단계 인증 '30일 묻지 않기'가 씀), 실패면 빈 문자열
async function checkDevice(req, res, user) {
    try {
        let id = cookieOf(req, DEVICE_COOKIE);
        if (!DEVICE_RULE.test(id)) {
            id = crypto.randomUUID();
            res.cookie(DEVICE_COOKIE, id, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 400 * 86400000 });
        }
        const ua = String(req.headers?.['user-agent'] ?? '').slice(0, 255);
        const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM lk_login_device WHERE mb_no = ?', [user.mb_no]);
        const [known] = Number(n) ? await pool.query('SELECT 1 FROM lk_login_device WHERE mb_no = ? AND device_id = ?', [user.mb_no, id]) : [[]];
        await pool.query(
            'INSERT INTO lk_login_device (mb_no, device_id, user_agent) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE last_seen = NOW(), user_agent = VALUES(user_agent)',
            [user.mb_no, id, ua],
        );
        if (!Number(n) || known.length || !(await settings()).newDeviceAlert) return id;
        const name = deviceName(ua);
        const when = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(5, 16).replace('T', ' ');
        await slackDm.sendDm(user.user_id, `🔐 새 기기에서 hibye에 로그인했어요 · ${name} · ${when}. 본인이 아니면 바로 비밀번호를 바꿔 주세요(마이페이지).`).catch(() => {});
        await notify({ cpId: user.cp_id, audience: 'user', targetMbNo: user.mb_no, category: 'system', title: '새 기기에서 로그인했어요', body: `${name} · ${when} — 본인이 아니면 비밀번호를 바꿔 주세요`, href: '/mypage' });
        return id;
    } catch (e) {
        console.error('login device check:', e.message);
        return '';
    }
}

module.exports = { settings, validate, isLocked, onFail, onSuccess, checkDevice, deviceName, DEFAULTS, _clearCache: () => ((cached = null), (cachedAt = 0)) };
