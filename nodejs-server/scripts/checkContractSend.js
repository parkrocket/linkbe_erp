// 견적·계약서 보내기·발송 이력·보기 링크 점검: node scripts/checkContractSend.js  (DB·메일 가짜)
const assert = require('assert');
const crypto = require('crypto');
const pool = require('../src/config/dbPromise');

const calls = [];
let state = {};
pool.query = async (sql, params) => {
    calls.push({ sql, params });
    if (/FROM wk_contract_send WHERE token_hash = \?/.test(sql)) return [state.doc ? [state.doc] : []];
    if (/^UPDATE wk_contract_send SET revoked_at/.test(sql)) return [{ affectedRows: state.revoked ?? 1 }];
    return [{ affectedRows: 1, insertId: 7 }];
};
const Contract = require('../src/models/contractModel');
Contract.findById = async (cpId, id) => (cpId === 1 && id === 3 ? { id: 3 } : undefined);
const Admin = require('../src/models/adminModel');
Admin.findByUserId = async () => ({ mb_no: 5, user_id: 'me@linkbe.kr' });
const mailer = require('../src/utils/mailer');
const mails = [];
let mailFails = false;
mailer.sendMail = async m => {
    if (mailFails) throw new Error('smtp');
    mails.push(m);
};
const ctrl = require('../src/controllers/workContractController');
const call = async (fn, req, handler = fn) => {
    const res = { code: 200, headers: {} };
    res.status = c => ((res.code = c), res);
    res.json = b => ((res.body = b), res);
    res.set = (k, v) => ((res.headers[k] = v), res);
    await handler({ userCpId: 1, userId: 'me@linkbe.kr', params: {}, body: {}, ...req }, res);
    return res;
};
const body = { kind: 'estimate', to: 'A@x.kr, b@y.kr', subject: '[링크비] 견적서', message: '확인 부탁드려요', title: '견적서 1', css: 'td{color:red}', html: '<p>견적</p><script>alert(1)</script>' };

(async () => {
    // 보내기: 메일 먼저(링크 포함·소문자·중복 제거), 성공하면 저장 — 토큰은 해시만, 문서는 정제
    let res = await call(ctrl.sendDoc, { params: { id: '3' }, body: { ...body, copyToMe: true } });
    assert.deepStrictEqual(res.body, { ok: true });
    assert.strictEqual(mails[0].to, 'a@x.kr, b@y.kr');
    assert.strictEqual(mails[0].bcc, 'me@linkbe.kr', '나에게 사본');
    const link = mails[0].text.match(/\/doc\/([A-Za-z0-9_-]{43})/);
    assert.ok(link && mails[0].text.includes('확인 부탁드려요'));
    const ins = calls.find(c => /^INSERT INTO wk_contract_send/.test(c.sql)).params;
    assert.strictEqual(ins[9], crypto.createHash('sha256').update(link[1]).digest('hex'), '토큰은 해시로 저장');
    assert.ok(!ins.includes(link[1]), '토큰 원문은 저장 안 함');
    assert.ok(!/script/.test(ins[8]) && /견적/.test(ins[8]), '문서 정제');
    assert.deepStrictEqual([ins[0], ins[1], ins[11]], [1, 3, 5]);
    // 메일 실패 → 502, 저장 없음
    calls.length = 0;
    mailFails = true;
    res = await call(ctrl.sendDoc, { params: { id: '3' }, body });
    assert.deepStrictEqual([res.code, res.body.error], [502, 'Mail failed']);
    assert.ok(!calls.some(c => /^INSERT INTO wk_contract_send/.test(c.sql)));
    mailFails = false;
    // 잘못된 값
    for (const bad of [{ to: 'nope' }, { to: '' }, { to: 'a@x.kr,b@x.kr,c@x.kr,d@x.kr,e@x.kr,f@x.kr' }, { kind: 'x' }, { subject: '' }, { html: '' }, { html: 'x'.repeat(950000) }]) {
        res = await call(ctrl.sendDoc, { params: { id: '3' }, body: { ...body, ...bad } });
        assert.strictEqual(res.code, 400, JSON.stringify(bad).slice(0, 50));
    }
    // 다른 회사·없는 견적 404
    assert.strictEqual((await call(ctrl.sendDoc, { userCpId: 2, params: { id: '3' }, body })).code, 404);
    assert.strictEqual((await call(ctrl.sends, { params: { id: '9' } })).code, 404);
    // 링크 끊기 — 이미 끊었으면 404
    assert.strictEqual((await call(ctrl.revokeSend, { params: { id: '3', sid: '7' } })).code, 200);
    state = { revoked: 0 };
    assert.strictEqual((await call(ctrl.revokeSend, { params: { id: '3', sid: '7' } })).code, 404);

    // 공개 보기: 형식이 다른 토큰은 DB 조회 없이 404, 맞으면 문서 + 열람 기록, no-store·noindex
    const router = require('../src/routes/publicDoc');
    const handler = router.stack.find(l => l.route?.path === '/:token').route.stack[0].handle;
    calls.length = 0;
    res = await call(null, { params: { token: 'short' } }, handler);
    assert.deepStrictEqual([res.code, calls.length], [404, 0]);
    state = { doc: { id: 7, kind: 'estimate', doc_title: '견적서 1', doc_css: 'td{}', doc_html: '<p>x</p><img src=x onerror=alert(1)>', expires_at: 'T' } };
    res = await call(null, { params: { token: link[1] } }, handler);
    assert.strictEqual(res.body.doc.title, '견적서 1');
    assert.ok(!/onerror/.test(res.body.doc.html), '내보낼 때도 정제');
    assert.ok(calls.some(c => /view_count = view_count \+ 1/.test(c.sql)), '열람 기록');
    assert.deepStrictEqual([res.headers['Cache-Control'], res.headers['X-Robots-Tag']], ['no-store', 'noindex']);
    state = {};
    assert.strictEqual((await call(null, { params: { token: link[1] } }, handler)).code, 404, '끊김·만료');

    console.log('checkContractSend: 모든 점검 통과');
    process.exit(0);
})().catch(e => {
    console.error(e);
    process.exit(1);
});
