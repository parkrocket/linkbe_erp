// 변경 기록 점검: node scripts/checkAudit.js  (DB 가짜 — 실제 연결 없음)
const assert = require('assert');
const pool = require('../src/config/dbPromise');

const calls = [];
let answer = async () => [[]];
pool.query = async (sql, params = []) => (calls.push({ sql, params }), answer(sql, params));
const conn = { query: pool.query };
const last = re => calls.filter(c => re.test(c.sql)).pop();

const ctx = require('../src/utils/requestContext');
const BalanceLog = require('../src/models/balanceLog');
const { CredentialLog } = require('../src/models/clientModel');
const Audit = require('../src/models/auditModel');

// 요청 컨텍스트 미들웨어로 감싼 실행
const inRequest = (fn, req = { ip: '::ffff:203.0.113.5', headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0' } }) =>
    new Promise((resolve, reject) => ctx.middleware(req, {}, () => fn().then(resolve, reject)));

(async () => {
    // ── 1단계: 기록에 ip·ua ──
    await inRequest(() => BalanceLog.insert(conn, { cpId: 1, mbNo: 3, actorMbNo: 1, kind: 'admin', before: { stip: 1, vaca: 0 }, after: { stip: 2, vaca: 0 }, memo: '조정' }));
    let c = last(/INSERT INTO lk_balance_log/);
    assert.ok(/ip, ua\)/.test(c.sql) && c.params.includes('203.0.113.5') && c.params.includes('Chrome / Windows'), JSON.stringify(c.params));

    await inRequest(() => CredentialLog.insert(null, { cpId: 1, clientId: 2, target: 'secret', action: 'view', actor: { no: 1, name: '관리자' } }));
    c = last(/INSERT INTO wk_credential_log/);
    assert.ok(c.params.includes('203.0.113.5') && c.params.includes('Chrome / Windows'));

    // 요청 밖(크론) → NULL, 실패 없음
    await BalanceLog.insert(conn, { cpId: 1, mbNo: 3, actorMbNo: 0, kind: 'grant', before: { stip: 1, vaca: 0 }, after: { stip: 2, vaca: 0 }, memo: '2026-12 월차 자동 부여' });
    c = last(/INSERT INTO lk_balance_log/);
    assert.deepStrictEqual(c.params.slice(-2), [null, null]);

    // 보안 기록
    await inRequest(() => Audit.securityLog('ip_block', { cpId: null, mbNo: null, summary: 'IP 203.0.113.9 30분 차단' }));
    c = last(/INSERT INTO lk_security_log/);
    assert.deepStrictEqual(c.params, [null, null, 'ip_block', 'IP 203.0.113.9 30분 차단', '203.0.113.5', 'Chrome / Windows']);
    answer = async () => {
        throw new Error('db down');
    };
    const origErr = console.error;
    console.error = () => {};
    await Audit.securityLog('2fa_lock', { cpId: 1, mbNo: 3, summary: 'x' }); // throw 없음
    console.error = origErr;
    answer = async () => [[]];
    console.log('checkAudit: 1단계 통과');

    // ── 2단계: 목록 ──
    calls.length = 0;
    const T = 1765700000;
    answer = async sql => {
        if (/FROM lk_perm_log/.test(sql)) return [[{ id: 1, at_sec: T, target_type: 'user', summary: '이하이님 권한을 바꿨어요', ip: '203.0.113.5', ua: 'Chrome / Windows', actor_name: '김링크' }]];
        if (/FROM wk_credential_log/.test(sql))
            return [
                [
                    { id: 2, at_sec: T + 10, target: 'secret', action: 'view', credential_id: 4, file_id: null, actor_name: '이하이', client_name: '체험단', credential_label: '호스팅', ip: null },
                    { id: 3, at_sec: T - 10, target: 'credential', action: 'delete', credential_id: 9, file_id: null, actor_name: '이하이', client_name: null, credential_label: null, ip: null },
                ],
            ];
        if (/FROM lk_balance_log/.test(sql)) return [[{ id: 4, at_sec: T + 5, kind: 'grant', actor_mb_no: 0, stip_before: 1, stip_after: 2, vaca_before: 0, vaca_after: 0, memo: '2026-12 월차 자동 부여', target_name: '박바이', ip: null }]];
        if (/FROM lk_security_log/.test(sql)) return [[{ id: 5, at_sec: T + 20, kind: 'ip_block', summary: '로그인 실패 반복 — IP 1.2.3.4 30분 자동 차단', ip: '1.2.3.4', ua: null, actor_name: null }]];
        return [[]];
    };
    let r = await Audit.list(1, {});
    assert.deepStrictEqual(r.items.map(i => i.kind), ['security', 'secret', 'grant', 'perm', 'client'], '최신순');
    const by = Object.fromEntries(r.items.map(i => [i.kind, i]));
    assert.strictEqual(by.secret.text, '거래처 체험단 · 호스팅 비밀번호 열람');
    assert.strictEqual(by.client.text, '거래처 (삭제됨) · (삭제됨) 삭제');
    assert.deepStrictEqual([by.grant.actor, by.grant.text], ['시스템', '박바이 · 2026-12 월차 자동 부여 (연차 1 → 2)']);
    assert.deepStrictEqual([by.perm.where, by.secret.where, by.security.actor], ['203.0.113.5 · Chrome / Windows', null, '시스템']);
    assert.strictEqual(by.perm.at, new Date(T * 1000).toISOString());
    // 회사 범위 — 보안 기록만 회사 공통(NULL)도
    for (const c of calls) assert.strictEqual(c.params[0], 1, c.sql);
    assert.ok(/l\.cp_id = \? OR l\.cp_id IS NULL/.test(calls.find(c => /lk_security_log/.test(c.sql)).sql));

    // 종류·사람·기간 필터
    calls.length = 0;
    await Audit.list(1, { kinds: ['secret'], actor: 7, days: 7 });
    assert.strictEqual(calls.length, 1);
    assert.ok(/l\.action IN \(\?\)/.test(calls[0].sql) && /l\.actor_no = \?/.test(calls[0].sql));
    assert.deepStrictEqual(calls[0].params, [1, 7, ['view', 'copy', 'download'], 7]);
    calls.length = 0;
    await Audit.list(1, { kinds: ['leave'] });
    assert.deepStrictEqual(calls[0].params, [1, ['apply', 'cancel'], 30]);

    // API: 잘못된 값 400, no-store
    const ctrl = require('../src/controllers/auditController');
    const call = async query => {
        const res = { code: 200, headers: {} };
        res.status = c => ((res.code = c), res);
        res.json = b => ((res.body = b), res);
        res.set = (k, v) => ((res.headers[k] = v), res);
        await ctrl.list({ userCpId: 1, query }, res);
        return res;
    };
    for (const q of [{ kind: 'nope' }, { days: '5' }, { actor: 'x' }, { actor: '-1' }]) assert.strictEqual((await call(q)).code, 400, JSON.stringify(q));
    const ok = await call({ kind: 'all', days: '90' });
    assert.deepStrictEqual([ok.code, ok.headers['Cache-Control'], ok.body.items.length], [200, 'no-store', 5]);
    console.log('checkAudit: 2단계 통과');
    process.exit(0);
})().catch(e => {
    console.error(e);
    process.exit(1);
});
