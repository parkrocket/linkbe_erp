// 연동 상태·연결 테스트 점검: node scripts/checkIntegrations.js  (외부 클라이언트 가짜 — 실제 Slack·Google·SMTP 호출 없음)
const assert = require('assert');
Object.assign(process.env, {
    SLACK_BOT_TOKEN: 'xoxb-secret-token',
    GOOGLE_CALENDAR_ID: 'cal-id',
    GOOGLE_CLIENT_EMAIL: 'svc@proj.iam.gserviceaccount.com',
    GOOGLE_PRIVATE_KEY: 'PRIVATE-KEY-SECRET',
    KCP_ENV: 'live',
    SMTP_HOST: '',
    SMTP_USER: '',
    SMTP_PASS: 'mail-secret',
    SLACK_SHOP_CHANNEL: '#결제',
});
const ctrl = require('../src/controllers/integrationsController');

const call = async (fn, req) => {
    const res = { code: 200, headers: {} };
    res.status = c => ((res.code = c), res);
    res.json = b => ((res.body = b), res);
    res.set = (k, v) => ((res.headers[k] = v), res);
    await fn({ params: {}, body: {}, userId: 'admin@x.kr', ...req }, res);
    return res;
};

(async () => {
    // 상태: 비밀값은 절대 안 나감
    let res = await call(ctrl.status, {});
    const json = JSON.stringify(res.body);
    for (const secret of ['xoxb-secret-token', 'PRIVATE-KEY-SECRET', 'mail-secret', 'cal-id']) assert.ok(!json.includes(secret), secret);
    assert.strictEqual(res.headers['Cache-Control'], 'no-store');
    const by = Object.fromEntries(res.body.items.map(i => [i.key, i]));
    assert.deepStrictEqual(by.slack.state, 'ok');
    assert.deepStrictEqual(by.slack.channels, ['#hibye-관리', '#결제', '#출퇴근']);
    assert.strictEqual(by.mail.state, 'setup', 'SMTP 없음 → 설정 필요');
    assert.strictEqual(by.sms.state, 'soon');
    assert.strictEqual(by.siteCheck.state, 'soon');

    // 테스트 — 가짜 의존성
    const posted = [];
    ctrl._deps.slack = () => ({ auth: { test: async () => ({ team: '링크비' }) }, chat: { postMessage: async m => posted.push(m) } });
    res = await call(ctrl.test, { params: { name: 'slack' } });
    assert.deepStrictEqual([res.body.ok, posted[0].channel], [true, '#hibye-관리']);

    ctrl._deps.calendar = () => ({ calendars: { get: async () => ({ data: { summary: 'Linkbe 회사 일정' } }) } });
    res = await call(ctrl.test, { params: { name: 'calendar' } });
    assert.ok(res.body.ok && res.body.message.includes('Linkbe 회사 일정'));

    // 실패는 짧은 한국어, 외부 오류 원문은 안 나감
    ctrl._deps.calendar = () => ({ calendars: { get: async () => Promise.reject(new Error('invalid_grant: secret detail')) } });
    const origErr = console.error;
    console.error = () => {};
    res = await call(ctrl.test, { params: { name: 'calendar' } });
    assert.ok(!res.body.ok && !res.body.message.includes('secret detail'));

    // 시간 초과(8초) — 테스트에선 짧게
    ctrl._deps.timeoutMs = 50;
    ctrl._deps.slack = () => ({ auth: { test: () => new Promise(() => {}) }, chat: { postMessage: async () => {} } });
    res = await call(ctrl.test, { params: { name: 'slack' } });
    assert.ok(!res.body.ok && res.body.message.includes('응답'));
    console.error = origErr;

    ctrl._deps.kcpConfig = () => ({ ready: true, env: 'live' });
    res = await call(ctrl.test, { params: { name: 'payment' } });
    assert.ok(res.body.ok && res.body.message.includes('실결제'));

    res = await call(ctrl.test, { params: { name: 'mail' } });
    assert.ok(!res.body.ok && res.body.message.includes('설정'));

    res = await call(ctrl.test, { params: { name: 'sms' } });
    assert.strictEqual(res.code, 404);

    console.log('checkIntegrations: 모든 점검 통과');
})().catch(e => {
    console.error(e);
    process.exit(1);
});
