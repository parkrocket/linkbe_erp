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

(async () => {
    stage1();
    stage2();
})().catch(e => {
    console.error(e);
    process.exit(1);
});
