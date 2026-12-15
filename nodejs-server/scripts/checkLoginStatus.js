// 계정 상태 점검: node scripts/checkLoginStatus.js  (DB 없이 모델을 가짜로 대체)
// 승인된 계정만 로그인·API 접근, 관리자 API는 admin만
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const assert = require('assert');
const jwt = require('jsonwebtoken');

const User = require('../src/models/userModel');
let loginUser;
User.findByEmail = (email, cb) => cb(null, loginUser);
User.comparePassword = (pw, hash, cb) => cb(null, true);
let statusRow;
User.findStatusById = async () => statusRow;

// 로그인 보호(실패 차단·새 기기)는 checkLoginProtect.js에서 따로 점검 — 여기선 가짜(require.cache)
const lpPath = require.resolve('../src/utils/loginProtect');
require.cache[lpPath] = { id: lpPath, filename: lpPath, loaded: true, exports: { isLocked: async () => false, onFail: () => {}, onSuccess: () => {}, checkDevice: async () => {} } };
require('../src/models/permissionModel').groupsFor = async () => []; // 묶음은 checkWorkAuth·checkPermission에서
const userController = require('../src/controllers/userController');
const { requireAuth } = require('../src/middlewares/requireAuth');
const { requireAdmin } = require('../src/middlewares/requireAdmin');

const fakeRes = () => {
    const r = { code: 200, cookies: [] };
    r.status = c => ((r.code = c), r);
    r.json = b => ((r.body = b), r);
    r.cookie = (name, value, options) => (r.cookies.push(name), (r.cookieOptions = options), (r.token = value));
    r.clearCookie = (name, options) => (r.cleared = { name, options });
    return r;
};
const runMiddleware = (mw, req) =>
    new Promise(resolve => {
        const res = fakeRes();
        res.json = b => (resolve({ code: res.code, body: b }), res);
        mw(req, res, () => resolve({ code: 'next', req }));
    });

(async () => {
    // 로그인: 승인 대기·거절·비활성 → 200 + loginSuccess:false + 사유, 쿠키 없음
    for (const [status, reason] of [
        ['pending', 'Pending approval'],
        ['rejected', 'Registration rejected'],
        ['inactive', 'Account inactive'],
    ]) {
        loginUser = { user_id: 'a@b.c', user_password: 'hash', user_status: status };
        const res = fakeRes();
        await userController.login({ body: { email: 'a@b.c', password: 'x' } }, res);
        assert.strictEqual(res.code, 200, status);
        assert.strictEqual(res.body.loginSuccess, false, status);
        assert.strictEqual(res.body.error, reason);
        assert.deepStrictEqual(res.cookies, [], `${status}: 쿠키 발급 금지`);
        assert.ok(!res.body.token, `${status}: 토큰 응답 금지`);
    }
    // 없는 계정 → 비밀번호 틀림과 같은 문구 (가입 여부 노출 금지)
    loginUser = undefined;
    const none = fakeRes();
    await userController.login({ body: { email: 'none@b.c', password: 'x' } }, none);
    assert.deepStrictEqual(none.body, { loginSuccess: false, error: 'Invalid credentials' });
    // 승인 → 로그인 성공
    loginUser = { user_id: 'a@b.c', user_password: 'hash', user_status: 'approved' };
    const ok = fakeRes();
    await userController.login({ body: { email: 'a@b.c', password: 'x' } }, ok);
    assert.strictEqual(ok.body.loginSuccess, true);
    assert.deepStrictEqual(ok.cookies, ['x_auth']);
    // 쿠키 보안 (2026-11-02 전환 후): 화면 코드가 읽지 못하게, 24시간(JWT 만료와 같음), 다른 사이트 요청엔 안 실림
    assert.deepStrictEqual(ok.cookieOptions, { httpOnly: true, secure: false, sameSite: 'lax', maxAge: 24 * 60 * 60 * 1000, path: '/' });
    assert.ok(!('token' in ok.body), '로그인 응답 본문에 토큰을 싣지 않음 (쿠키로만)');
    // JWT 만료도 쿠키와 같은 24시간
    const ttlOf = token => (d => d.exp - d.iat)(jwt.decode(token));
    assert.strictEqual(ttlOf(ok.token), 24 * 60 * 60);
    // '로그인 상태 유지'(remember: true)만 30일 — 쿠키·JWT 둘 다. true가 아닌 값(문자열 등)은 24시간
    const DAY = 24 * 60 * 60;
    for (const [remember, days] of [[true, 30], ['true', 1], [1, 1], [false, 1]]) {
        const r = fakeRes();
        await userController.login({ body: { email: 'a@b.c', password: 'x', remember } }, r);
        assert.strictEqual(r.cookieOptions.maxAge, days * DAY * 1000, `remember=${JSON.stringify(remember)} 쿠키`);
        assert.strictEqual(ttlOf(r.token), days * DAY, `remember=${JSON.stringify(remember)} JWT`);
    }
    // 운영은 HTTPS 전용
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const prod = fakeRes();
    await userController.login({ body: { email: 'a@b.c', password: 'x' } }, prod);
    assert.strictEqual(prod.cookieOptions.secure, true);
    // 로그아웃도 같은 속성으로 지워야 브라우저가 같은 쿠키로 인식
    const out = fakeRes();
    userController.logout({}, out);
    assert.deepStrictEqual(out.cleared, { name: 'x_auth', options: { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } });
    process.env.NODE_ENV = prevEnv;

    // requireAuth: 유효한 토큰이어도 비활성·없는 계정은 401, 승인이면 통과 + 권한·회사 설정
    const token = jwt.sign({ userId: 'a@b.c' }, process.env.JWT_SECRET_KEY);
    const req = () => ({ path: '/gtw/gtwStatus', headers: { cookie: `x_auth=${token}` } });
    statusRow = { user_status: 'inactive', user_role: 'member', cp_id: 1 };
    let r = await runMiddleware(requireAuth, req());
    assert.strictEqual(r.code, 401);
    assert.strictEqual(r.body.error, 'Account not active');
    statusRow = undefined;
    r = await runMiddleware(requireAuth, req());
    assert.strictEqual(r.code, 401, '삭제된 계정');
    statusRow = { user_status: 'approved', user_role: 'admin', cp_id: 3 };
    r = await runMiddleware(requireAuth, req());
    assert.strictEqual(r.code, 'next');
    assert.strictEqual(r.req.userId, 'a@b.c');
    assert.strictEqual(r.req.userRole, 'admin');
    assert.strictEqual(r.req.userCpId, 3);
    assert.strictEqual(r.req.perms.accounts, 'edit', '최고 관리자는 모든 메뉴 수정');
    statusRow = { user_status: 'approved', user_role: 'member', cp_id: 3, perm_override: { inquiries: 'view' } };
    r = await runMiddleware(requireAuth, req());
    assert.deepStrictEqual([r.req.perms.inquiries, r.req.perms.accounts], ['view', undefined], '메뉴 권한 (매 요청 DB 값)');

    // requireAdmin: member 403, admin 통과
    r = await runMiddleware(requireAdmin, { userRole: 'member' });
    assert.strictEqual(r.code, 403);
    assert.strictEqual(r.body.error, 'Admin only');
    r = await runMiddleware(requireAdmin, { userRole: 'admin' });
    assert.strictEqual(r.code, 'next');

    // /users/auth(공개 경로): 비활성·거절·대기 계정은 토큰이 유효해도 isAuth:false — 화면이 로그인 상태로 보이지 않게
    for (const status of ['inactive', 'rejected', 'pending']) {
        User.findByEmail = (id, cb) => cb(null, { user_id: id, user_name: '홍', user_password: 'hash', user_status: status });
        const ar = fakeRes();
        await new Promise(resolve => {
            ar.json = b => ((ar.body = b), resolve(), ar);
            userController.auth({ body: { x_auth: token } }, ar);
        });
        assert.strictEqual(ar.body.isAuth, false, status);
        assert.strictEqual(ar.body.error, 'Account not active');
    }
    User.findByEmail = (id, cb) => cb(null, { user_id: id, user_name: '홍', user_password: 'hash', user_status: 'approved', user_role: 'member', perm_override: { ledger: 'view' } });
    const okAuth = fakeRes();
    await new Promise(resolve => {
        okAuth.json = b => ((okAuth.body = b), resolve(), okAuth);
        userController.auth({ body: { x_auth: token } }, okAuth);
    });
    assert.strictEqual(okAuth.body.isAuth, true);
    assert.deepStrictEqual([okAuth.body.user.perms.ledger, okAuth.body.user.perms.home, okAuth.body.user.perms.accounts], ['view', 'edit', undefined], '화면용 메뉴 권한');

    // refresh: 요청 바디의 userId가 아닌 토큰 주인(req.userId)으로 조회
    let refreshedId;
    User.findByEmail = (id, cb) => ((refreshedId = id), cb(null, { user_id: id, user_password: 'hash' }));
    const rr = fakeRes();
    userController.refresh({ body: { userId: 'someone@else' }, userId: 'me@linkbe' }, rr);
    assert.strictEqual(refreshedId, 'me@linkbe');
    assert.ok(!('user_password' in rr.body.user));

    console.log('checkLoginStatus ✅');
    process.exit(0);
})().catch(err => {
    console.error('checkLoginStatus 실패 ❌', err.message);
    process.exit(1);
});
