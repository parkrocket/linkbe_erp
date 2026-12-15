// 업무 도구 메뉴 권한 점검: node scripts/checkWorkAuth.js  (DB·Slack 가짜 — 실제 호출 없음)
// requireAuth가 매 요청 계산한 req.perms로 /api/work 라우터가 메뉴별 보기/수정을 막는지 확인
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
process.env.SLACK_BOT_TOKEN = 'xoxb-test-invalid';
process.env.JWT_SECRET_KEY = 'check-work-auth-secret';
const assert = require('assert');
const jwt = require('jsonwebtoken');
const pool = require('../src/config/dbPromise');

// ── SQL 확인용 pool 가짜 ──
let lastSql = '';
pool.query = async sql => ((lastSql = sql), [[]]);

const User = require('../src/models/userModel');
const Permission = require('../src/models/permissionModel');
const { requireAuth } = require('../src/middlewares/requireAuth');

const realFind = User.findStatusById;
const realGroups = Permission.groupsFor;
const token = jwt.sign({ userId: 'hong@example.com' }, process.env.JWT_SECRET_KEY);
let account;
let groups = [];
User.findStatusById = async () => account;
Permission.groupsFor = async () => groups;
const base = { mb_no: 7, user_status: 'approved', user_role: 'member', cp_id: 1, perm_override: null };

const mw = () =>
    new Promise(resolve => {
        const req = { path: '/work/expenses', headers: { cookie: `x_auth=${token}` } };
        const res = { status: () => ({ json: b => resolve(b) }) };
        requireAuth(req, res, () => resolve(req));
    });

(async () => {
    // ── requireAuth: 묶음 + 개별 조정 → req.perms, 관리자는 전부 수정 ──
    account = { ...base };
    groups = [{ ledger: 'view' }];
    let req = await mw();
    assert.deepStrictEqual([req.perms.ledger, req.perms.home, req.perms.clients], ['view', 'edit', undefined]);
    account = { ...base, perm_override: '{"ledger":"edit","clients":"view"}' }; // DB JSON이 문자열로 와도
    req = await mw();
    assert.deepStrictEqual([req.perms.ledger, req.perms.clients], ['edit', 'view']);
    account = { ...base, user_role: 'admin' };
    req = await mw();
    assert.deepStrictEqual([req.perms.accounts, req.perms.clients], ['edit', 'edit']);
    assert.ok(!('workDoc' in req) && !('expenseApprover' in req) && !('clientSecret' in req), '예전 권한 값이 남아 있음');

    // ── 쿼리: 예전 스위치 칸을 읽지 않고, 묶음은 회사 범위 + base 또는 연결된 custom ──
    await realFind('x');
    assert.ok(/perm_override/.test(lastSql) && !/work_doc_access|expense_approver|client_secret_access|homepage_access/.test(lastSql));
    await realGroups(7, 1);
    assert.ok(/cp_id = \?/.test(lastSql) && /kind = 'base'/.test(lastSql) && /lk_user_perm_group/.test(lastSql));

    // ── 실제 라우터 ──
    const express = require('express');
    const app = express();
    let perms = {};
    app.use((r, _res, next) => Object.assign(r, { userId: 'hong@example.com', userCpId: 1, userRole: 'member', perms }) && next());
    app.use('/api/work', require('../src/routes/work'));
    const server = app.listen(0);
    const port = server.address().port;
    const send = async (method, p) => {
        const res = await fetch(`http://127.0.0.1:${port}/api/work${p}`, { method, headers: { 'content-type': 'application/json' }, body: method === 'GET' ? undefined : '{}' });
        return { status: res.status, body: await res.json().catch(() => null) };
    };
    const status = async (method, p) => (await send(method, p)).status;

    // 권한 없음 → 모든 업무 메뉴 403(메뉴 키를 알려 줌), 경비는 그대로
    const menuPaths = {
        contracts: [['GET', '/contracts'], ['GET', '/contracts/companies?q=a'], ['GET', '/contracts/1'], ['POST', '/contracts'], ['DELETE', '/contracts/1'], ['GET', '/boards/viral'], ['POST', '/boards/viral/1/comments']],
        ledger: [['GET', '/ledger'], ['GET', '/ledger/1'], ['POST', '/ledger'], ['DELETE', '/ledger/1']],
        siteContracts: [['GET', '/site-contracts'], ['POST', '/site-contracts'], ['DELETE', '/site-contracts/1']],
        clients: [['GET', '/clients'], ['POST', '/clients'], ['GET', '/clients/1'], ['POST', '/clients/1/credentials/2/reveal'], ['POST', '/clients/1/files'], ['GET', '/clients/1/files/2'], ['DELETE', '/clients/1/files/2']],
    };
    perms = { home: 'edit' };
    for (const [menu, list] of Object.entries(menuPaths))
        for (const [method, p] of list) {
            const r = await send(method, p);
            assert.deepStrictEqual([r.status, r.body.error, r.body.menu], [403, 'No permission', menu], `${method} ${p}`);
        }
    for (const p of ['/doc-settings', '/accounts']) assert.strictEqual(await status('GET', p), 403, `GET ${p} 권한 없는 직원에게 열려 있음`);
    assert.strictEqual(await status('GET', '/summary'), 200, '경비 API가 막힘');

    // 보기만 → 읽기 통과·쓰기 403 (Review Focus: 화면 우회 저장)
    perms = { contracts: 'view', ledger: 'view', siteContracts: 'view', clients: 'view' };
    for (const [method, p] of [['POST', '/contracts'], ['POST', '/contracts/1'], ['DELETE', '/contracts/1'], ['POST', '/boards/viral'], ['POST', '/ledger'], ['DELETE', '/ledger/1'], ['POST', '/site-contracts'], ['POST', '/clients'], ['POST', '/clients/1/memo'], ['POST', '/clients/1/star'], ['POST', '/clients/1/files'], ['DELETE', '/clients/1/files/2']])
        assert.strictEqual(await status(method, p), 403, `${method} ${p} 보기 권한으로 저장됨`);
    for (const [method, p] of [['GET', '/doc-settings/item-templates'], ['GET', '/accounts'], ['POST', '/clients/1/credentials/2/reveal'], ['POST', '/clients/1/legacy-memo/reveal']])
        assert.notStrictEqual(await status(method, p), 403, `${method} ${p} 보기 권한으로 못 읽음`);

    // 업무 설정 쓰기는 workSettings 수정만 — 견적·장부 수정 권한으로는 안 됨, 읽기는 그 메뉴로 가능
    const settingWrites = [
        ['POST', '/doc-settings/categories'], ['POST', '/doc-settings/categories/1'], ['POST', '/doc-settings/categories/1/move'], ['DELETE', '/doc-settings/categories/1'],
        ['POST', '/doc-settings/item-templates'], ['POST', '/doc-settings/item-templates/1'], ['POST', '/doc-settings/item-templates/1/move'], ['DELETE', '/doc-settings/item-templates/1'],
        ['POST', '/doc-settings/doc-templates'], ['POST', '/doc-settings/doc-templates/1'], ['DELETE', '/doc-settings/doc-templates/1'],
        ['POST', '/accounts'], ['POST', '/accounts/1'], ['DELETE', '/accounts/1'],
    ];
    perms = { contracts: 'edit', ledger: 'edit' };
    for (const [method, p] of settingWrites) {
        const r = await send(method, p);
        assert.deepStrictEqual([r.status, r.body.menu], [403, 'workSettings'], `${method} ${p} 업무 설정 권한 없이 열림`);
    }
    perms = { workSettings: 'edit' };
    for (const [method, p] of settingWrites) assert.notStrictEqual(await status(method, p), 403, `${method} ${p} 업무 설정 권한자가 막힘`);
    for (const p of ['/doc-settings', '/accounts']) assert.notStrictEqual(await status('GET', p), 403, `GET ${p} 업무 설정 권한자가 못 읽음`);

    // 거래처 권한이 업무 문서 메뉴를 열지 않음
    perms = { clients: 'edit' };
    assert.strictEqual(await status('POST', '/clients'), 400, '접속정보 권한자가 막힘'); // 권한 통과 후 입력 오류
    assert.strictEqual(await status('GET', '/contracts'), 403, '접속정보 권한이 견적 메뉴를 엶');
    server.close();

    console.log('checkWorkAuth ✅');
    process.exit(0);
})().catch(err => {
    console.error('checkWorkAuth 실패 ❌', err.message);
    process.exit(1);
});
