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
    process.exit(0);
})().catch(e => {
    console.error(e);
    process.exit(1);
});
