// 계정·권한 묶음 점검: node scripts/checkPermission.js  (DB·Slack 가짜 — 실제 연결 없음)
const assert = require('assert');
const P = require('../src/utils/permissions');

// ── 1단계: 권한 계산 ──
function stage1() {
    const all = P.effectivePerms({ isSuper: true, groups: [], override: null });
    for (const m of P.MENUS) assert.strictEqual(all[m.key], 'edit', `최고 관리자 ${m.key}`);

    let p = P.effectivePerms({ isSuper: false, groups: [{ inquiries: 'view' }, { inquiries: 'edit', shop: 'view' }], override: null });
    assert.deepStrictEqual(p, { inquiries: 'edit', shop: 'view', home: 'edit', vaca: 'edit', calendar: 'edit' });
    assert.ok(!('accounts' in p));

    // 개별 조정이 묶음을 덮음 — none이면 묶음이 edit여도 없음
    p = P.effectivePerms({ isSuper: false, groups: [{ inquiries: 'edit' }], override: { inquiries: 'none', ledger: 'view' } });
    assert.ok(!('inquiries' in p));
    assert.strictEqual(p.ledger, 'view');
    // 고정 메뉴는 개별로도 못 뺌, 문자열 JSON도 받음
    p = P.effectivePerms({ isSuper: false, groups: ['{"ledger":"edit"}'], override: '{"home":"none"}' });
    assert.deepStrictEqual([p.home, p.ledger], ['edit', 'edit']);

    assert.strictEqual(P.cleanGroupPerms({ accounts: 'edit' }), null);
    assert.deepStrictEqual(P.cleanGroupPerms({ home: 'edit' }), {});
    assert.strictEqual(P.cleanGroupPerms({ foo: 'edit' }), null);
    assert.strictEqual(P.cleanGroupPerms({ ledger: 'none' }), null);
    assert.strictEqual(P.cleanGroupPerms(null), null);
    assert.deepStrictEqual(P.cleanOverride({ clients: 'none' }), { clients: 'none' });
    assert.strictEqual(P.cleanOverride({ accounts: 'view' }), null);
    assert.strictEqual(P.cleanOverride([]), null);

    assert.strictEqual(P.can({ ledger: 'view' }, 'ledger', 'edit'), false);
    assert.strictEqual(P.can({ ledger: 'edit' }, 'ledger'), true);
    assert.strictEqual(P.can(undefined, 'ledger'), false);
    console.log('checkPermission: 1단계 통과');
}

// ── 2단계: requireMenu — GET은 보기, 그 밖은 수정, level 명시는 그대로 ──
function stage2() {
    const { requireMenu, requireAnyMenu } = require('../src/middlewares/requireMenu');
    const run = (mw, method, perms) => {
        const out = {};
        const res = { status: c => ((out.code = c), res), json: b => ((out.body = b), res) };
        mw({ method, perms }, res, () => (out.next = true));
        return out.next ? 'next' : [out.code, out.body];
    };
    assert.strictEqual(run(requireMenu('ledger'), 'GET', { ledger: 'view' }), 'next');
    assert.deepStrictEqual(run(requireMenu('ledger'), 'POST', { ledger: 'view' }), [403, { error: 'No permission', menu: 'ledger' }]);
    assert.deepStrictEqual(run(requireMenu('ledger'), 'DELETE', { ledger: 'view' }), [403, { error: 'No permission', menu: 'ledger' }]);
    assert.strictEqual(run(requireMenu('ledger'), 'POST', { ledger: 'edit' }), 'next');
    assert.strictEqual(run(requireMenu('clients', 'view'), 'POST', { clients: 'view' }), 'next');
    assert.deepStrictEqual(run(requireMenu('ledger'), 'GET', undefined), [403, { error: 'No permission', menu: 'ledger' }]);
    assert.strictEqual(run(requireAnyMenu(['board', 'popup']), 'POST', { board: 'view', popup: 'edit' }), 'next');
    assert.deepStrictEqual(run(requireAnyMenu(['board', 'popup'], 'edit'), 'GET', { board: 'view' }), [403, { error: 'No permission', menu: 'board' }]);
    console.log('checkPermission: 2단계 통과');
}

// ── 3단계: 계정·권한 API (가짜 pool·Slack) ──
async function stage3() {
    const pool = require('../src/config/dbPromise');
    const calls = [];
    let state;
    const reset = () => {
        calls.length = 0;
        state = {
            target: { mb_no: 3, user_id: 'kim@x', user_name: '김직원', user_role: 'member', user_status: 'approved', perm_override: null, two_factor: 0, updated_sec: null },
            admins: 2,
            customIds: [11, 12],
            group: { id: 11, name: '영업', kind: 'custom', perms: '{"inquiries":"edit"}', updated_sec: 100 },
            used: 0,
        };
    };
    const answer = async (sql, params) => {
        calls.push({ sql, params });
        if (/FROM lk_user WHERE cp_id = \? AND mb_no = \? .*FOR UPDATE/.test(sql)) return [[state.target]];
        if (/COUNT\(\*\) AS n FROM lk_user WHERE/.test(sql)) return [[{ n: state.admins }]];
        if (/FROM lk_perm_group WHERE cp_id = \? AND kind = 'custom' AND id IN/.test(sql)) return [params[1].filter(id => state.customIds.includes(id)).map(id => ({ id }))];
        if (/FROM lk_perm_group WHERE cp_id = \? AND id = \? FOR UPDATE/.test(sql)) return [[state.group]];
        if (/COUNT\(\*\) AS n FROM lk_user_perm_group/.test(sql)) return [[{ n: state.used }]];
        if (/SELECT group_id FROM lk_user_perm_group/.test(sql)) return [[]];
        if (/MAX\(sort_order\)/.test(sql)) return [[{ n: 4 }]];
        if (/FROM lk_perm_group WHERE cp_id = \? ORDER BY/.test(sql)) return [[{ id: 1, name: '직원 (기본)', kind: 'base', perms: '{}', updated_sec: 1 }, { ...state.group }]];
        if (/^INSERT|^UPDATE|^DELETE/.test(sql)) return [{ affectedRows: 1, insertId: 21 }];
        return [[]];
    };
    pool.query = answer;
    pool.getConnection = async () => ({ query: answer, beginTransaction: async () => {}, commit: async () => {}, rollback: async () => calls.push({ sql: 'ROLLBACK' }), release: () => {} });
    const Admin = require('../src/models/adminModel');
    Admin.findByUserId = async (cpId, userId) => ({ mb_no: 1, user_name: userId === 'kim@x' ? '김직원' : '관리자' });
    const slack = require('../src/utils/slack');
    const sent = [];
    slack.sendSlackMessage = async (ch, text) => sent.push([ch, text]);
    const ctrl = require('../src/controllers/permissionController');
    const call = async (fn, req) => {
        const res = { code: 200, headers: {} };
        res.status = c => ((res.code = c), res);
        res.json = b => ((res.body = b), res);
        res.set = (k, v) => ((res.headers[k] = v), res);
        await fn({ userId: 'boss@x', userCpId: 1, params: {}, body: {}, perms: {}, ...req }, res);
        return res;
    };
    const save = body => call(ctrl.saveAccount, { params: { mbNo: '3' }, body: { groupIds: [], override: {}, isSuper: false, twoFactor: false, updatedAt: null, ...body } });
    const wrote = re => calls.some(c => re.test(c.sql));

    // 저장 성공: 묶음 다시 연결 + 개별 조정 + 기록 + Slack 1건
    reset();
    sent.length = 0;
    let res = await save({ groupIds: [11], override: { ledger: 'view' } });
    assert.deepStrictEqual([res.code, res.body, res.headers['Cache-Control']], [200, { ok: true }, 'no-store']);
    assert.ok(wrote(/^INSERT INTO lk_user_perm_group/) && wrote(/^UPDATE lk_user SET perm_override/) && wrote(/^INSERT INTO lk_perm_log/));
    assert.strictEqual(sent.length, 1);
    assert.ok(sent[0][1].includes('김직원') && sent[0][1].includes('+1'), sent[0][1]);

    // 2단계 인증 켜기 — 저장·기록 요약, boolean 아니면 400
    reset();
    sent.length = 0;
    res = await save({ twoFactor: true });
    assert.strictEqual(res.code, 200);
    assert.ok(calls.find(c => /^UPDATE lk_user SET perm_override/.test(c.sql)).params.includes(1), 'two_factor 저장');
    assert.ok(sent[0][1].includes('2단계 인증 켬'), sent[0][1]);
    assert.strictEqual((await save({ twoFactor: 'yes' })).code, 400);

    // 자기 자신 400, 동시 수정 409, 마지막 최고 관리자 409, accounts·모르는 묶음 400
    reset();
    state.target.user_id = 'boss@x';
    res = await save({});
    assert.deepStrictEqual([res.code, res.body.error], [400, 'Self']);
    reset();
    state.target.updated_sec = 500;
    assert.deepStrictEqual((await save({ updatedAt: '499' })).body.error, 'Permission changed');
    reset();
    state.target.user_role = 'admin';
    state.admins = 1;
    res = await save({ isSuper: false });
    assert.deepStrictEqual([res.code, res.body.error], [409, 'Last admin']);
    assert.ok(!wrote(/^UPDATE lk_user/), '거절인데 저장됨');
    reset();
    assert.deepStrictEqual((await save({ override: { accounts: 'view' } })).code, 400);
    assert.deepStrictEqual((await save({ groupIds: [99] })).body.error, 'invalid');
    assert.deepStrictEqual((await save({ groupIds: ['x'] })).code, 400);
    reset();
    state.target.user_status = 'pending'; // 승인 안 된 계정은 최고 관리자로 못 지정
    assert.deepStrictEqual((await save({ isSuper: true })).body.error, 'invalid');

    // 묶음: super·base 삭제 400, 쓰는 사람 있으면 409, super 메뉴 저장 400, base 이름 변경 400
    reset();
    state.group = { ...state.group, kind: 'super' };
    assert.deepStrictEqual((await call(ctrl.deleteGroup, { params: { id: '11' } })).body.error, 'Fixed group');
    assert.deepStrictEqual((await call(ctrl.updateGroup, { params: { id: '11' }, body: { perms: {}, updatedAt: '100' } })).body.error, 'Fixed group');
    state.group = { ...state.group, kind: 'base' };
    assert.deepStrictEqual((await call(ctrl.deleteGroup, { params: { id: '11' } })).body.error, 'Fixed group');
    assert.deepStrictEqual((await call(ctrl.updateGroup, { params: { id: '11' }, body: { name: '새 이름', updatedAt: '100' } })).body.error, 'Fixed group');
    assert.deepStrictEqual((await call(ctrl.updateGroup, { params: { id: '11' }, body: { perms: { ledger: 'view' }, updatedAt: '100' } })).body, { ok: true }, 'base 메뉴는 바꿀 수 있음');
    reset();
    state.used = 2;
    assert.deepStrictEqual((await call(ctrl.deleteGroup, { params: { id: '11' } })).code, 409);
    assert.deepStrictEqual((await call(ctrl.updateGroup, { params: { id: '11' }, body: { perms: {}, updatedAt: '99' } })).body.error, 'Permission changed');
    assert.deepStrictEqual((await call(ctrl.createGroup, { body: { name: '디자인', perms: { accounts: 'edit' } } })).code, 400);
    assert.deepStrictEqual((await call(ctrl.createGroup, { body: { name: ' ', perms: {} } })).code, 400);
    assert.deepStrictEqual((await call(ctrl.createGroup, { body: { name: '디자인', perms: { popup: 'edit' } } })).body, { id: 21 });

    // 권한 요청: 같은 사람·메뉴·날짜면 같은 dedupe 키, 처음 저장 때만 Slack, 고정·accounts·모르는 키 400, 사유 200자
    reset();
    sent.length = 0;
    const ask = body => call(ctrl.request, { userId: 'kim@x', body });
    res = await ask({ menu: 'ledger', reason: 'x'.repeat(300) });
    assert.deepStrictEqual([res.code, res.body.ok], [200, true]);
    const ins = calls.filter(c => /INSERT IGNORE INTO lk_notification/.test(c.sql));
    assert.ok(ins[0].params.includes('accounts'), '받는 쪽 = 계정·권한(최고 관리자)');
    assert.ok(/^perm-req:1:ledger:\d{4}-\d{2}-\d{2}$/.test(ins[0].params[7]), ins[0].params[7]);
    assert.ok(ins[0].params.some(p => typeof p === 'string' && p.includes('x'.repeat(200)) && !p.includes('x'.repeat(201))), '사유 200자');
    assert.strictEqual(sent.length, 1);
    pool.query = async (sql, params) => (/INSERT IGNORE INTO lk_notification/.test(sql) ? [{ affectedRows: 0 }] : answer(sql, params)); // 같은 키 두 번째
    await ask({ menu: 'ledger' });
    assert.strictEqual(sent.length, 1, '하루 두 번째 요청은 Slack 안 감');
    pool.query = answer;
    for (const menu of ['home', 'accounts', 'nope', undefined]) assert.strictEqual((await ask({ menu })).code, 400, String(menu));
    assert.deepStrictEqual((await call(ctrl.request, { userId: 'kim@x', perms: { ledger: 'view' }, body: { menu: 'ledger' } })).body.error, 'Already');
    console.log('checkPermission: 3단계 통과');
}

(async () => {
    stage1();
    stage2();
    await stage3();
    process.exit(0);
})().catch(e => {
    console.error(e);
    process.exit(1);
});
