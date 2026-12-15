// 견적 입금 등록·개인결제 연결 점검: node scripts/checkContractPayment.js  (DB 가짜)
const assert = require('assert');
const pool = require('../src/config/dbPromise');

const calls = [];
let state = {};
const answer = async (sql, params) => {
    calls.push({ sql, params });
    if (/SELECT id, total FROM wk_contract WHERE cp_id = \? AND id = \? FOR UPDATE/.test(sql)) return [state.contract ? [state.contract] : []];
    if (/SUM\(amount\)/.test(sql)) return [[{ paid: state.sum }]];
    if (/^DELETE FROM wk_contract_payment WHERE cp_id/.test(sql)) return [{ affectedRows: state.deleted ?? 1 }];
    if (/FROM wk_contract WHERE cp_id = \? AND id = \?$/.test(sql.trim())) return [state.row ? [state.row] : []];
    if (/FROM hp_product WHERE id = \?/.test(sql)) return [state.product ? [state.product] : []];
    if (/^INSERT INTO hp_product/.test(sql)) return [{ insertId: 77 }];
    return [{ affectedRows: 1, insertId: 1 }];
};
pool.query = answer;
pool.getConnection = async () => ({ query: answer, beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {} });

const Contract = require('../src/models/contractModel');
const Admin = require('../src/models/adminModel');
Admin.findByUserId = async () => ({ mb_no: 5 });
const ctrl = require('../src/controllers/workContractController');
const call = async (fn, req) => {
    const res = { code: 200 };
    res.status = c => ((res.code = c), res);
    res.json = b => ((res.body = b), res);
    await fn({ userCpId: 1, userId: 'a@x', params: {}, body: {}, perms: {}, ...req }, res);
    return res;
};
const pay = { paidOn: '2026-12-01', amount: 1100000, kind: 'deposit', payer: '(주)체험단', account: '기업', memo: '' };

(async () => {
    // 입금 추가 → 합계 다시 계산, 남은 금액 0이면 완납
    state = { contract: { id: 3, total: 1000000 }, sum: 1100000 };
    let res = await call(ctrl.addPayment, { params: { id: '3' }, body: pay });
    assert.deepStrictEqual(res.body, { paidAmount: 1100000, isPaidFull: true });
    const upd = calls.find(c => /^UPDATE wk_contract SET paid_amount/.test(c.sql));
    assert.deepStrictEqual(upd.params, [1100000, 1, 3]);
    assert.ok(calls.some(c => /^INSERT INTO wk_contract_payment/.test(c.sql) && c.params.includes(5)), '등록자');
    // 일부만 → 완납 아님
    calls.length = 0;
    state = { contract: { id: 3, total: 1000000 }, sum: 500000 };
    res = await call(ctrl.addPayment, { params: { id: '3' }, body: { ...pay, amount: 500000 } });
    assert.deepStrictEqual(res.body, { paidAmount: 500000, isPaidFull: false });
    // 잘못된 값 400, 없는 견적 404
    for (const bad of [{ amount: 0 }, { amount: 1.5 }, { paidOn: '2026-02-30' }, { kind: 'x' }, { memo: 'x'.repeat(201) }, { amount: 3000000000 }])
        assert.strictEqual((await call(ctrl.addPayment, { params: { id: '3' }, body: { ...pay, ...bad } })).code, 400, JSON.stringify(bad));
    state = { contract: null };
    assert.strictEqual((await call(ctrl.addPayment, { params: { id: '3' }, body: pay })).code, 404);
    // 삭제 → 다시 계산, 없는 입금 404
    state = { contract: { id: 3, total: 1000000 }, sum: 0 };
    res = await call(ctrl.removePayment, { params: { id: '3', pid: '9' } });
    assert.deepStrictEqual(res.body, { paidAmount: 0, isPaidFull: false });
    state = { contract: { id: 3, total: 1000000 }, sum: 0, deleted: 0 };
    assert.strictEqual((await call(ctrl.removePayment, { params: { id: '3', pid: '9' } })).code, 404);

    // 견적 수정은 입금액을 바꾸지 않음
    calls.length = 0;
    await Contract.update(1, 3, { categoryId: null, items: [], managers: [], paidAmount: 999, updatedAt: 'x' }).catch(() => {});
    const u = calls.find(c => /^UPDATE wk_contract SET doc_no/.test(c.sql));
    assert.ok(u && !/paid_amount/.test(u.sql), '수정 SQL에 paid_amount');

    // 개인결제로 등록 — 개인결제 수정 권한 필요, 새로 만들거나 있던 링크
    res = await call(ctrl.payLink, { params: { id: '3' }, body: { title: 't', price: 1000 }, perms: { contracts: 'edit' } });
    assert.deepStrictEqual([res.code, res.body.menu], [403, 'shop']);
    const perms = { contracts: 'edit', shop: 'edit' };
    state = { row: { id: 3, pay_product_id: null } };
    calls.length = 0;
    res = await call(ctrl.payLink, { params: { id: '3' }, body: { title: '[체험***] 운영 · 잔금', price: 6985000 }, perms });
    assert.deepStrictEqual([res.body.productId, res.body.existing, /\/pay\/77$/.test(res.body.url)], [77, false, true]);
    assert.ok(calls.some(c => /^UPDATE wk_contract SET pay_product_id/.test(c.sql) && c.params[0] === 77));
    state = { row: { id: 3, pay_product_id: 50 }, product: { id: 50 } };
    res = await call(ctrl.payLink, { params: { id: '3' }, body: {}, perms });
    assert.deepStrictEqual([res.body.productId, res.body.existing], [50, true]);
    state = { row: { id: 3, pay_product_id: null } };
    assert.strictEqual((await call(ctrl.payLink, { params: { id: '3' }, body: { title: '', price: 1000 }, perms })).code, 400);
    console.log('checkContractPayment: 모든 점검 통과');
    process.exit(0);
})().catch(e => {
    console.error(e);
    process.exit(1);
});
