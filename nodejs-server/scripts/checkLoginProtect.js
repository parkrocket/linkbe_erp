// 로그인 보호(실패 자동 차단·새 기기 알림) 점검: node scripts/checkLoginProtect.js  (pool·Slack 가짜 — DB 접속·실제 전송 없음)
const assert = require('assert');
process.env.COMPANY_IP = '1.1.1.1';
const pool = require('../src/config/dbPromise');

const calls = [];
let answer = async () => [[]];
pool.query = async (sql, params) => (calls.push({ sql, params }), answer(sql, params));
// Slack 채널·DM 가짜 — require.cache 교체(직접 대입은 무시됨)
const fake = (rel, exports) => {
    const p = require.resolve(rel);
    require.cache[p] = { id: p, filename: p, loaded: true, exports };
};
const sent = [];
const dms = [];
fake('../src/utils/slack', { sendSlackMessage: async (ch, t) => sent.push([ch, t]) });
fake('../src/utils/slackDm', { sendDm: async (email, t) => dms.push([email, t]) });

const LP = require('../src/utils/loginProtect');
const rateLimit = require('../src/utils/rateLimit');
const settingsRow = v => [[{ value: JSON.stringify(v) }]];

(async () => {
    // ── 설정: 없으면 기본값, 검증 ──
    answer = async () => [[]];
    LP._clearCache();
    assert.deepStrictEqual(await LP.settings(), { autoBlock: true, maxFails: 5, windowMin: 15, blockMin: 30, newDeviceAlert: true });
    assert.deepStrictEqual(LP.validate({ autoBlock: true, maxFails: 2, windowMin: 15, blockMin: 30, newDeviceAlert: true }), { error: 'Invalid maxFails' });
    assert.deepStrictEqual(LP.validate({ autoBlock: true, maxFails: 5, windowMin: 61, blockMin: 30, newDeviceAlert: true }), { error: 'Invalid windowMin' });
    assert.deepStrictEqual(LP.validate({ autoBlock: 'yes', maxFails: 5, windowMin: 15, blockMin: 30, newDeviceAlert: true }), { error: 'Invalid autoBlock' });
    assert.ok(LP.validate({ autoBlock: false, maxFails: 3, windowMin: 5, blockMin: 1440, newDeviceAlert: false }).value);

    // ── IP 5회 실패 → 5번째에 자동 차단(만료 시각), 4번째까진 아님 ──
    rateLimit.reset();
    calls.length = 0;
    sent.length = 0;
    answer = async () => [{ affectedRows: 1 }];
    for (let i = 0; i < 4; i++) await LP.onFail('9.9.9.9', 'A@x.kr ');
    assert.ok(!calls.some(c => /INSERT INTO lk_blocked_ip/.test(c.sql)), '4번째까지 차단 안 함');
    await LP.onFail('9.9.9.9', 'a@x.kr');
    const ins = calls.find(c => /INSERT INTO lk_blocked_ip/.test(c.sql));
    assert.ok(ins && /INTERVAL \? MINUTE/.test(ins.sql) && ins.params.includes('9.9.9.9') && ins.params.includes(30));
    // 이미 수동(영구) 차단된 IP는 만료를 붙이지 않음
    assert.ok(/expires_at = IF\(expires_at IS NULL, NULL/.test(ins.sql));
    assert.ok(sent[0][0] === '#hibye-관리' && sent[0][1].includes('9.9.9.9'));

    // 사무실·서버 IP는 차단 안 함
    calls.length = 0;
    for (let i = 0; i < 6; i++) await LP.onFail('1.1.1.1', 'b@x.kr');
    for (let i = 0; i < 6; i++) await LP.onFail('127.0.0.1', 'b2@x.kr');
    assert.ok(!calls.some(c => /INSERT INTO lk_blocked_ip/.test(c.sql)), '보호 IP');

    // 설정에서 끄면 차단 안 함
    rateLimit.reset();
    LP._clearCache();
    calls.length = 0;
    answer = async sql => (/FROM hp_site_setting/.test(sql) ? settingsRow({ autoBlock: false, maxFails: 5, windowMin: 15, blockMin: 30, newDeviceAlert: true }) : [{ affectedRows: 1 }]);
    for (let i = 0; i < 6; i++) await LP.onFail('8.8.8.8', 'c@x.kr');
    assert.ok(!calls.some(c => /INSERT INTO lk_blocked_ip/.test(c.sql)), '자동 차단 꺼짐');

    // ── 계정 10회 → 잠김(IP 달라도), 성공하면 풀림 ──
    rateLimit.reset();
    for (let i = 0; i < 10; i++) await LP.onFail(`2.2.2.${i}`, 'lock@x.kr');
    assert.strictEqual(await LP.isLocked(' LOCK@x.kr'), true);
    assert.strictEqual(await LP.isLocked('other@x.kr'), false);
    LP.onSuccess('2.2.2.1', 'lock@x.kr');
    assert.strictEqual(await LP.isLocked('lock@x.kr'), false);

    // ── 새 기기 ──
    LP._clearCache();
    const req = cookie => ({ headers: { cookie, 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36' } });
    const res = () => {
        const r = { cookies: [] };
        r.cookie = (name, value, opts) => r.cookies.push({ name, value, opts });
        return r;
    };
    const user = { mb_no: 7, cp_id: 3, user_id: 'kim@x.kr', user_name: '김OO' };

    // 기기 기록이 하나도 없으면(첫 로그인·배포 직후) 기록만, 알림 없음 + 쿠키 발급
    dms.length = 0;
    calls.length = 0;
    answer = async sql => (/COUNT\(\*\)/.test(sql) ? [[{ n: 0 }]] : /FROM hp_site_setting/.test(sql) ? [[]] : [{ affectedRows: 1 }]);
    let r = res();
    await LP.checkDevice(req(''), r, user);
    assert.strictEqual(r.cookies[0].name, 'hb_device');
    assert.ok(r.cookies[0].opts.httpOnly && r.cookies[0].opts.maxAge > 300 * 86400000);
    assert.ok(calls.some(c => /INSERT INTO lk_login_device/.test(c.sql)));
    assert.strictEqual(dms.length, 0, '첫 기기는 조용히');

    // 기록이 있는데 처음 보는 기기 → 본인 DM + 웹 알림
    calls.length = 0;
    answer = async sql => (/COUNT\(\*\)/.test(sql) ? [[{ n: 2 }]] : /SELECT 1 FROM lk_login_device/.test(sql) ? [[]] : /FROM hp_site_setting/.test(sql) ? [[]] : [{ affectedRows: 1 }]);
    r = res();
    await LP.checkDevice(req('hb_device=11111111-1111-4111-8111-111111111111'), r, user);
    assert.strictEqual(r.cookies.length, 0, '쿠키가 있으면 다시 안 만듦');
    assert.strictEqual(dms[0][0], 'kim@x.kr');
    assert.ok(dms[0][1].includes('Chrome') && dms[0][1].includes('Windows'));
    const noti = calls.find(c => /INSERT IGNORE INTO lk_notification/.test(c.sql));
    assert.ok(noti && noti.params.includes('user') && noti.params.includes(7));

    // 아는 기기 → 알림 없음(마지막 시각만)
    dms.length = 0;
    answer = async sql => (/COUNT\(\*\)/.test(sql) ? [[{ n: 2 }]] : /SELECT 1 FROM lk_login_device/.test(sql) ? [[{ 1: 1 }]] : /FROM hp_site_setting/.test(sql) ? [[]] : [{ affectedRows: 1 }]);
    await LP.checkDevice(req('hb_device=11111111-1111-4111-8111-111111111111'), res(), user);
    assert.strictEqual(dms.length, 0);

    // 이상한 쿠키 값은 새로 발급
    r = res();
    await LP.checkDevice(req('hb_device=../../etc'), r, user);
    assert.strictEqual(r.cookies[0].name, 'hb_device');

    // 기기 확인이 DB 오류여도 throw 안 함(로그인은 그대로)
    answer = async () => {
        throw new Error('db down');
    };
    const origErr = console.error;
    console.error = () => {};
    await LP.checkDevice(req(''), res(), user);
    await LP.onFail('3.3.3.3', 'z@x.kr');
    console.error = origErr;

    console.log('checkLoginProtect: 모든 점검 통과');
})().catch(e => {
    console.error(e);
    process.exit(1);
});
