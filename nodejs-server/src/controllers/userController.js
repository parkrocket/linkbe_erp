const jwt = require('jsonwebtoken');
const User = require('../models/userModel');
const Permission = require('../models/permissionModel');
const { effectivePerms } = require('../utils/permissions');
const secretKey = process.env.JWT_SECRET_KEY;

const { toSafeUser } = require('../utils/safeUser');
const { validateRegister } = require('../utils/registerValidation');
const { escapeSlack } = require('../utils/slackEscape');
const Company = require('../models/companyModel');
const { normalizeIp } = require('../utils/ipBlock');
const LoginProtect = require('../utils/loginProtect'); // 로그인 실패 자동 차단·새 기기 알림
const TwoFactor = require('../utils/twoFactor'); // 2단계 인증(Slack DM 번호)
const slack = require('../utils/slack'); // 호출 시점에 slack.sendSlackMessage 참조 (점검 스크립트에서 가짜 교체 가능)
const { notify } = require('../utils/notify'); // 웹 알림(실패해도 throw 없음)

const ADMIN_URL = 'https://hibye.kr/admin/pending'; // 가입 승인 화면

// 로그인 쿠키 발급·삭제는 utils/authCookie (속성·기간 한 곳). 유효 기간: 기본 24시간, '로그인 상태 유지' 30일
// 비활성화·비밀번호 변경은 requireAuth가 매 요청 DB에서 확인하므로 기간과 관계없이 즉시 차단
const { TOKEN_TTL_MS, REMEMBER_TTL_MS, issueLoginCookie, clearLoginCookie, isRevoked } = require('../utils/authCookie');

// 로그인 차단 상태 → 사유 (approved만 로그인 가능)
const LOGIN_BLOCKED_REASONS = {
    pending: 'Pending approval',
    rejected: 'Registration rejected',
    inactive: 'Account inactive',
};

exports.login = async (req, res) => {
    const { email, password } = req.body;
    const ip = normalizeIp(req.ip);

    // 같은 계정 실패가 많으면 비밀번호 확인 전에 거절 — 없는 계정도 같은 응답(가입 여부 노출 없음)
    // 2단계 인증 번호를 5번 틀린 계정도 10분 동안 같은 응답
    if ((await LoginProtect.isLocked(email)) || TwoFactor.isLocked(email)) {
        return res.status(200).json({ loginSuccess: false, error: 'Too many attempts' });
    }

    User.findByEmail(email, (err, user) => {
        //return res.status(500).json({ message: 'Login successful', user: user });

        if (err) {
            return res.status(200).json({ loginSuccess: false, error: 'Database query error' });
        }
        if (!user) {
            // 없는 계정도 비밀번호 틀림과 같은 문구 — 문구로 가입 여부를 알 수 없게
            LoginProtect.onFail(ip, email); // 실패 횟수(반복되면 IP 자동 차단) — 기다리지 않음, throw 없음
            return res.status(200).json({ loginSuccess: false, error: 'Invalid credentials' });
        }

        User.comparePassword(password, user.user_password, async (err, isMatch) => {
            if (err) {
                return res.status(200).json({ loginSuccess: false, error: 'Error comparing passwords' });
            }
            if (!isMatch) {
                LoginProtect.onFail(ip, email);
                return res.status(200).json({ loginSuccess: false, error: 'Invalid credentials' });
            }
            // 비밀번호가 맞으면 실패 횟수 초기화(계정 상태와 무관)
            LoginProtect.onSuccess(ip, email);

            // 승인된 계정만 로그인 — 비밀번호 확인 뒤에 검사해 비밀번호 모르는 사람에게 계정 상태를 알리지 않음
            // 실패 형식은 기존과 같이 200 + loginSuccess:false (기존 react-app이 이 형식에서만 안내를 띄움)
            const blockedReason = LOGIN_BLOCKED_REASONS[user.user_status];
            if (blockedReason) {
                return res.status(200).json({ loginSuccess: false, error: blockedReason });
            }

            // remember는 true일 때만 30일 (문자열 'false' 등은 기본 24시간)
            const remember = req.body.remember === true;
            try {
                // 2단계 인증 대상(최고 관리자·켠 직원)이고 믿는 기기가 아니면 쿠키 대신 Slack DM 번호 → /users/login/verify
                if (TwoFactor.required(user) && !(await TwoFactor.isTrusted(req, user))) {
                    const started = await TwoFactor.start(user, remember);
                    if (!started.ok) {
                        await slack.sendSlackMessage('#hibye-관리', `⚠️ ${escapeSlack(user.user_name)}님 2단계 인증 번호를 Slack으로 보내지 못했어요(Slack 계정·봇 확인)`).catch(() => {});
                        return res.status(200).json({ loginSuccess: false, error: 'Two factor unavailable' });
                    }
                    return res.status(200).json({ loginSuccess: false, twoFactor: true, challenge: started.challenge, channel: 'slack', expiresIn: TwoFactor.TTL_SEC });
                }
            } catch (e) {
                console.error('two factor start failed:', e.message);
                return res.status(200).json({ loginSuccess: false, error: 'Database query error' });
            }
            await finishLogin(req, res, user, remember);
        });
    });
};

// 로그인 마무리 — 쿠키·접속 IP·기기 확인(새 기기 알림) 후 응답. 돌려주는 값 = 기기 id(2단계 '30일 묻지 않기')
async function finishLogin(req, res, user, remember) {
    issueLoginCookie(res, user.user_id, remember ? REMEMBER_TTL_MS : TOKEN_TTL_MS);
    // 마지막 접속 IP 기록(관리 화면 IP 차단용) — 실패해도 로그인은 그대로
    User.recordAccess(user.user_id, normalizeIp(req.ip)).catch(e => console.error('login ip record failed:', e.message));
    // 처음 보는 기기면 본인에게 알림(기기 쿠키는 응답 전에 붙여야 해서 기다림 — 실패해도 throw 없음)
    const deviceId = await LoginProtect.checkDevice(req, res, user);
    // 토큰은 쿠키로만 (본문에 실으면 화면 스크립트가 읽을 수 있음)
    res.json({ loginSuccess: true, message: 'Login successful', user: toSafeUser(user) });
    return deviceId;
}

// 2단계 인증 번호 확인(공개 경로) — 맞으면 로그인 마무리, trustDevice면 이 기기 30일 묻지 않기
exports.verifyTwoFactor = async (req, res) => {
    try {
        const { challenge, code, trustDevice } = req.body || {};
        const r = await TwoFactor.verify({ challenge, code });
        if (!r.ok) return res.status(200).json({ loginSuccess: false, error: r.error, ...(r.left !== undefined && { left: r.left }) });
        const user = await User.findByEmailAsync(r.userId);
        // 그 사이 비활성화됐으면 로그인하지 않음
        if (!user || user.user_status !== 'approved') return res.status(200).json({ loginSuccess: false, error: LOGIN_BLOCKED_REASONS[user?.user_status] || 'Code expired' });
        const deviceId = await finishLogin(req, res, user, r.remember);
        if (trustDevice === true) await Promise.resolve(TwoFactor.trust(user.mb_no, deviceId)).catch(e => console.error('two factor trust failed:', e.message));
    } catch (e) {
        console.error('two factor verify failed:', e.message);
        if (!res.headersSent) res.status(200).json({ loginSuccess: false, error: 'Database query error' });
    }
};

// 2단계 인증 번호 다시 받기(공개 경로) — 30초 간격·최대 5번
exports.resendTwoFactor = async (req, res) => {
    try {
        const r = await TwoFactor.resend(req.body?.challenge);
        res.status(200).json(r.ok ? { ok: true, expiresIn: TwoFactor.TTL_SEC } : { ok: false, error: r.error });
    } catch (e) {
        console.error('two factor resend failed:', e.message);
        res.status(200).json({ ok: false, error: 'Database query error' });
    }
};

// 회원가입 — 서버 검증 → 중복 확인 → 승인 대기(pending) 저장 → 관리자 채널 알림
// (기존: 검증 없이 즉시 직원으로 등록, 중복 이메일은 DB 오류로 노출)
exports.register = async (req, res) => {
    const checked = validateRegister(req.body);
    if (!checked.ok) return res.status(400).json({ registerSuccess: false, error: checked.error });
    const input = checked.value;

    try {
        if (!(await Company.existsAsync(input.cpId))) {
            return res.status(400).json({ registerSuccess: false, error: 'Invalid company' });
        }
        const existing = await User.findStatusById(input.email);
        if (existing) {
            // 거절된 이메일은 재가입 대신 관리자 문의로 안내 (사용자 결정)
            const error = existing.user_status === 'rejected' ? 'Registration rejected' : 'Email already registered';
            return res.status(409).json({ registerSuccess: false, error });
        }
        await User.create(input);
        // 관리 화면 IP 차단용(가입 신청자도) — 실패해도 가입은 그대로
        await User.recordAccess(input.email, normalizeIp(req.ip)).catch(e => console.error('register ip record failed:', e.message));
    } catch (error) {
        // 동시 가입으로 고유키 충돌 시에도 중복으로 안내
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ registerSuccess: false, error: 'Email already registered' });
        }
        console.error('register error:', error.message);
        return res.status(500).json({ registerSuccess: false, error: 'Database query error' });
    }

    // 알림 실패는 가입 결과에 영향 없음 (sendSlackMessage가 오류를 기록만 함)
    await slack.sendSlackMessage('#hibye-관리', `${escapeSlack(input.name)}님이 가입 승인을 기다리고 있어요 → ${ADMIN_URL}`);
    await notify({ cpId: input.cpId, audience: 'pending', category: 'system', title: `새 직원 가입 신청 · ${input.name}`, body: '가입 승인에서 승인하거나 거절해 주세요', href: '/admin/pending' });
    return res.status(200).json({ registerSuccess: true });
};

exports.auth = (req, res) => {
    const token = req.body.x_auth;

    /*
    if (process.env.NODE_ENV === 'development') {
        console.log('개발');
    } else {
        console.log('실서버');
    }
    */

    if (!token) {
        return res.status(200).json({ isAuth: false, error: 'No token provided' });
    }

    jwt.verify(token, secretKey, (err, decoded) => {
        if (err) {
            return res.status(200).json({ isAuth: false, error: 'Invalid token' });
        }

        User.findByEmail(decoded.userId, (err, user) => {
            if (err) {
                return res.status(200).json({ isAuth: false, error: 'Database query error' });
            }
            if (!user) {
                return res.status(200).json({ isAuth: false, error: 'User not found' });
            }

            // 공개 경로라 requireAuth를 거치지 않음 → 여기서도 승인 상태 확인 (비활성화되면 화면도 바로 로그아웃 상태)
            if (user.user_status !== 'approved') {
                return res.status(200).json({ isAuth: false, error: 'Account not active' });
            }
            // 비밀번호를 바꾸기 전에 발급된 로그인(다른 기기)은 로그아웃 상태
            if (isRevoked(decoded.iat, user.pw_changed_at)) {
                return res.status(200).json({ isAuth: false, error: 'Session expired' });
            }
            // 화면은 이 perms(메뉴별 보기/수정)만 보고 메뉴·페이지·버튼을 정함 — requireAuth와 같은 계산
            Permission.groupsFor(user.mb_no, user.cp_id)
                .then(groups => res.json({ isAuth: true, user: { ...toSafeUser(user), perms: effectivePerms({ isSuper: user.user_role === 'admin', groups, override: user.perm_override }) } }))
                .catch(e => {
                    console.error('auth perms lookup failed:', e.message);
                    res.status(200).json({ isAuth: false, error: 'Database query error' });
                });
        });
    });
};

exports.refresh = (req, res) => {
    // 요청 바디의 userId 대신 토큰 주인(req.userId)만 조회 — 남의 정보 조회 차단
    User.findByEmail(req.userId, (err, user) => {
        //return res.status(500).json({ message: 'Login successful', user: user });

        if (err) {
            return res.status(200).json({ refreshSuccess: false, error: 'Database query error' });
        }
        if (!user) {
            return res.status(200).json({ refreshSuccess: false, error: 'User not found' });
        }

        return res.json({ refreshSuccess: true, message: 'refresh successful', user: toSafeUser(user) });
    });
};

exports.logout = (req, res) => {
    clearLoginCookie(res);
    res.json({ logoutSuccess: true });
};
