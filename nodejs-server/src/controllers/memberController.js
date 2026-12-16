const bcrypt = require('bcrypt');
const crypto = require('crypto');
const Member = require('../models/memberModel');
const { hashPassword, verifyPassword } = require('../utils/memberPassword');
const { validateRegister, validateProfile, validateNewPassword, EMAIL_RULE } = require('../utils/memberValidation');
const rateLimit = require('../utils/rateLimit');
const { escapeSlack } = require('../utils/slackEscape');
const { memberCookieOptions, issueMemberCookie, secretOf, COOKIE } = require('../middlewares/requireMember');
const slack = require('../utils/slack'); // 호출 시점 참조 (점검 스크립트에서 가짜 교체)
const mailer = require('../utils/mailer'); // 호출 시점 참조 (점검에서 가짜 교체)

// 고객 회원 API(/api/public/shop/members/*) — 직원 로그인과 분리
const MIN_FILL_MS = 3000; // 이보다 빨리 제출하면 봇으로 봄
const HOUR = 60 * 60 * 1000;
const LOGIN_WINDOW = 15 * 60 * 1000;
const LOGIN_MAX = 5;
const LOGIN_IP_MAX = 30; // 같은 IP에서 아이디를 바꿔 가며 시도하는 것 제한
// 없는 아이디도 bcrypt 비교 1회를 하도록(응답 시간으로 계정 존재를 알 수 없게)
const DUMMY_HASH = bcrypt.hashSync('dummy-password', 10);

const handle = fn => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        console.error('member api error:', error.message);
        if (!res.headersSent) res.status(500).json({ error: 'Server error' });
    }
};

const notify = async text => {
    try {
        await slack.sendSlackMessage(process.env.SLACK_SHOP_CHANNEL || '#결제', text);
    } catch (error) {
        console.error('member slack notice failed:', error.message);
    }
};

const brief = row => ({ id: row.id, loginId: row.login_id, name: row.name });
// 로그인 유지(이 기기) — 체크하면 30일, 아니면 1일(12-16 피그마)
const ttlDays = body => (body?.remember === true || body?.remember === '1' ? 30 : 1);

// ER_DUP_ENTRY → 어떤 칸이 겹쳤는지(메시지의 키 이름으로)
// 값에 'login_id'가 들어 있을 수 있으므로 'for key' 뒤의 키 이름(uq_login_id·uq_email)만 본다
const dupError = error => {
    if (error.code !== 'ER_DUP_ENTRY') return null;
    const key = String(error.message).split(' for key ').pop();
    if (/login_id/.test(key)) return 'Login id taken';
    if (/email/.test(key)) return 'Email taken';
    return null;
};

exports.register = handle(async (req, res) => {
    const body = req.body ?? {};
    const startedAt = Number(body.startedAt);
    const tooFast = !body.startedAt || !Number.isFinite(startedAt) || Date.now() - startedAt < MIN_FILL_MS;
    if (body.website || tooFast) return res.json({ ok: true }); // 봇에겐 성공처럼, 저장 안 함
    if (!rateLimit.hit(`register:${req.ip}`, 5, HOUR)) return res.status(429).json({ error: 'Too many requests' });

    const checked = validateRegister(body);
    if (checked.error) return res.status(400).json({ error: checked.error });
    secretOf(); // 쿠키를 못 만들면 가입 전에 실패
    const v = checked.value;
    let id;
    try {
        id = await Member.create({ passwordHash: await hashPassword(v.password), name: v.name, email: v.email, phone: v.phone, company: v.company });
    } catch (error) {
        const taken = dupError(error);
        if (taken) return res.status(409).json({ error: taken });
        throw error;
    }
    issueMemberCookie(res, id, 1);
    res.json({ ok: true, member: { id, loginId: null, name: v.name } });
    await notify(`[회원가입] ${escapeSlack(v.name)}님`);
});

// 이메일(12-16~) 또는 예전 아이디 — 화면은 email로 보냄, 예전 화면·북마크는 loginId
exports.login = handle(async (req, res) => {
    const raw = req.body?.email ?? req.body?.loginId;
    const loginId = typeof raw === 'string' ? raw.trim() : '';
    const password = req.body?.password;
    // 빈 값·너무 긴 값은 제한 키를 만들지 않고(메모리 보호) 바로 실패
    if (!loginId || loginId.length > 150) return res.status(401).json({ error: 'Invalid credentials' });
    const key = `login:${req.ip}|${loginId.toLowerCase()}`;
    // 확인 전에 먼저 센다(병렬 요청이 한도를 넘겨 시도하지 못하게). IP 총량·아이디 둘 중 하나라도 넘으면 429
    const ipOk = rateLimit.hit(`loginip:${req.ip}`, LOGIN_IP_MAX, LOGIN_WINDOW);
    const idOk = rateLimit.hit(key, LOGIN_MAX, LOGIN_WINDOW);
    if (!ipOk || !idOk) return res.status(429).json({ error: 'Too many attempts' });
    secretOf();

    const row = await Member.findForLogin(loginId);
    const result = await verifyPassword(password, row ? row.password_hash : DUMMY_HASH);
    // 예전 형식 해시는 bcrypt를 안 쓰므로 더미로 1회 보충 — 없는 아이디·bcrypt 사용자·예전 형식 모두 bcrypt 1회
    if (row && !String(row.password_hash).startsWith('$2')) await bcrypt.compare(String(password ?? ''), DUMMY_HASH).catch(() => false);
    if (!row || !result.ok) return res.status(401).json({ error: 'Invalid credentials' });
    rateLimit.clear(key); // IP 총량은 유지
    await Member.markLogin(row.id, result.needsRehash ? await hashPassword(password) : null);
    issueMemberCookie(res, row.id, ttlDays(req.body));
    res.json({ ok: true, member: brief(row) });
});

exports.logout = (req, res) => {
    res.clearCookie(COOKIE, memberCookieOptions());
    res.json({ ok: true });
};

exports.me = (req, res) => {
    const m = req.member;
    res.json({ member: { ...brief(m), email: m.email, phone: m.phone, company: m.company ?? null, createdAt: m.created_at } });
};

exports.updateMe = handle(async (req, res) => {
    const checked = validateProfile(req.body);
    if (checked.error) return res.status(400).json({ error: checked.error });
    // 회사명 칸을 보내지 않는 화면(예전 마이페이지)은 기존 값 유지
    if (req.body?.company === undefined) checked.value.company = req.member.company ?? null;
    // 이메일(비밀번호 재설정 수신처) 변경은 현재 비밀번호 확인
    const emailChanged = checked.value.email !== String(req.member.email ?? '').toLowerCase();
    if (emailChanged) {
        const match = await passwordMatches(req.member.id, req.body.currentPassword);
        if (match === 'limited') return tooMany(res);
        if (!match) return res.status(400).json({ error: 'Wrong password' });
    }
    try {
        await Member.updateProfile(req.member.id, checked.value, emailChanged);
    } catch (error) {
        if (dupError(error) === 'Email taken') return res.status(409).json({ error: 'Email taken' });
        throw error;
    }
    res.json({ ok: true });
});

// 현재 비밀번호 확인 (예전 형식 해시도 허용)
const passwordMatches = async (memberId, plain) => {
    if (!rateLimit.hit(`pw:${memberId}`, LOGIN_MAX, LOGIN_WINDOW)) return 'limited';
    const stored = await Member.findPasswordHash(memberId);
    const ok = stored ? (await verifyPassword(plain, stored)).ok : false;
    if (ok) rateLimit.clear(`pw:${memberId}`);
    return ok;
};
const tooMany = res => res.status(429).json({ error: 'Too many attempts' });

exports.changePassword = handle(async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    const error = validateNewPassword(newPassword);
    if (error) return res.status(400).json({ error });
    const match = await passwordMatches(req.member.id, currentPassword);
    if (match === 'limited') return tooMany(res);
    if (!match) return res.status(400).json({ error: 'Wrong password' });
    await Member.updatePassword(req.member.id, await hashPassword(newPassword));
    issueMemberCookie(res, req.member.id); // 기존 쿠키는 password_changed_at 때문에 무효 — 지금 기기는 새로 발급
    res.json({ ok: true });
});

exports.leave = handle(async (req, res) => {
    const match = await passwordMatches(req.member.id, req.body?.password);
    if (match === 'limited') return tooMany(res);
    if (!match) return res.status(400).json({ error: 'Wrong password' });
    if (!(await Member.leave(req.member.id))) return res.status(401).json({ error: 'Login required' }); // 이미 탈퇴
    res.clearCookie(COOKIE, memberCookieOptions());
    res.json({ ok: true });
    await notify(`[회원탈퇴] ${escapeSlack(req.member.name)}님`);
});

const sha256 = v => crypto.createHash('sha256').update(v).digest('hex');

// 대상 존재 여부를 응답으로 알 수 없게 항상 200 { ok: true } (제한 초과만 429) — 응답을 먼저 보내 시간 차이도 없앰
exports.forgotPassword = handle(async (req, res) => {
    if (!rateLimit.hit(`forgot:${req.ip}`, 5, HOUR)) return res.status(429).json({ error: 'Too many requests' });
    res.json({ ok: true });
    const raw = req.body?.email;
    const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (!EMAIL_RULE.test(email) || email.length > 150) return;

    // 운영에서 사이트 주소가 없으면 잘못된 링크가 나가지 않도록 보내지 않음
    const site = process.env.SHOP_SITE_URL || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3002');
    if (!site) {
        console.error('member reset mail skipped: SHOP_SITE_URL missing');
        return;
    }

    // 로그에는 수신자가 섞일 수 있는 메시지 대신 코드만
    try {
        const token = crypto.randomBytes(32).toString('hex');
        const target = await Member.setResetToken(email, sha256(token));
        if (!target) return;
        await mailer.sendMail({
            to: target.email, // 입력값이 아니라 DB 값
            subject: '[링크비] 비밀번호 재설정 안내',
            text: `${target.name}님, 안녕하세요.\n\n아래 링크에서 1시간 안에 새 비밀번호를 설정해 주세요.\n${site.replace(/\/+$/, '')}/password/reset?token=${token}\n\n비밀번호 재설정을 요청하지 않으셨다면 이 메일은 무시하셔도 됩니다.\n\n링크비`,
        });
    } catch (error) {
        console.error('member reset mail failed:', error.code || error.name);
    }
});

exports.resetPassword = handle(async (req, res) => {
    if (!rateLimit.hit(`reset:${req.ip}`, 10, HOUR)) return res.status(429).json({ error: 'Too many requests' });
    const { token, newPassword } = req.body ?? {};
    const error = validateNewPassword(newPassword);
    if (error) return res.status(400).json({ error });
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return res.status(400).json({ error: 'Invalid or expired token' });
    if (!(await Member.resetPasswordByToken(sha256(token), await hashPassword(newPassword)))) return res.status(400).json({ error: 'Invalid or expired token' });
    res.json({ ok: true }); // 자동 로그인 안 함
});
