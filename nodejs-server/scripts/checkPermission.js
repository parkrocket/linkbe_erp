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

(async () => {
    stage1();
})().catch(e => {
    console.error(e);
    process.exit(1);
});
