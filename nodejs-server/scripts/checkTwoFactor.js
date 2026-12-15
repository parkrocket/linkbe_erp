// 2단계 인증 점검: node scripts/checkTwoFactor.js  (DB·Slack 가짜 — 실제 DM 없음)
const assert = require('assert');
const path = require('path');
const pool = require('../src/config/dbPromise');

// Slack 가짜 — require.cache 교체(직접 대입은 무시됨)
const dms = [];
const notices = [];
let dmOk = true;
const fake = (rel, exports) => {
    const p = path.join(__dirname, rel);
    require.cache[require.resolve(p)] = { id: p, filename: p, loaded: true, exports };
};
fake('../src/utils/slackDm.js', { sendDm: async (email, text) => (dms.push([email, text]), dmOk) });
fake('../src/utils/slack.js', { sendSlackMessage: async (ch, text) => notices.push([ch, text]) });

const calls = [];
let rows = {}; // 가짜 DB 응답
pool.query = async (sql, params = []) => {
    calls.push({ sql, params });
    if (/^SELECT[\s\S]*FROM lk_login_challenge c/.test(sql)) return [rows.challenge ? [rows.challenge] : []];
    if (/FROM lk_login_device/.test(sql)) return [rows.device ? [rows.device] : []];
    return [{ affectedRows: 1 }];
};
const TF = require('../src/utils/twoFactor');
const rateLimit = require('../src/utils/rateLimit');
const user = { mb_no: 7, user_id: 'kim@x.kr', user_name: '김직원', user_role: 'member', two_factor: 1, pw_changed_at: null };

(async () => {
    // 대상
    assert.strictEqual(TF.required({ user_role: 'admin', two_factor: 0 }), true);
    assert.strictEqual(TF.required({ user_role: 'member', two_factor: 1 }), true);
    assert.strictEqual(TF.required({ user_role: 'member', two_factor: 0 }), false);

    // 시작: 이전 챌린지 지움 → 저장(번호 원문 없음) → DM 1건(6자리)
    let r = await TF.start(user, true);
    assert.ok(r.ok && /^[A-Za-z0-9_-]{43}$/.test(r.challenge));
    const code = dms[0][1].match(/\b(\d{6})\b/)[1];
    assert.strictEqual(dms[0][0], 'kim@x.kr');
    assert.ok(/^DELETE FROM lk_login_challenge WHERE mb_no = \?/.test(calls[0].sql), '같은 계정 이전 챌린지 지움');
    const ins = calls.find(c => /^INSERT INTO lk_login_challenge/.test(c.sql));
    assert.ok(!JSON.stringify(ins.params).includes(code), 'DB에 번호 원문');
    assert.ok(ins.params.includes(TF.hashCode(r.challenge, code)));

    // DM 실패 → ok:false + 저장한 챌린지 삭제
    dmOk = false;
    calls.length = 0;
    assert.deepStrictEqual(await TF.start(user, false), { ok: false });
    assert.ok(calls.some(c => /^DELETE FROM lk_login_challenge WHERE id = \?/.test(c.sql)));
    dmOk = true;

    // 확인
    const challenge = 'a'.repeat(43);
    const base = { id: challenge, mb_no: 7, code_hash: TF.hashCode(challenge, '123456'), remember: 1, attempts: 0, alive: 1, user_id: 'kim@x.kr', user_name: '김직원' };
    rows.challenge = { ...base };
    r = await TF.verify({ challenge, code: '123456' });
    assert.deepStrictEqual([r.ok, r.remember, r.userId], [true, true, 'kim@x.kr']);
    assert.ok(/^DELETE FROM lk_login_challenge WHERE id = \?/.test(calls[calls.length - 1].sql), '쓰면 삭제(재사용 불가)');

    rows.challenge = { ...base, attempts: 1 };
    r = await TF.verify({ challenge, code: '000000' });
    assert.deepStrictEqual(r, { ok: false, error: 'Invalid code', left: 3 });
    assert.deepStrictEqual((await TF.verify({ challenge, code: '12a456' })).error, 'Invalid code', '숫자 아닌 번호도 틀림으로');

    // 5번째 틀림 → 삭제·10분 잠금·#hibye-관리
    notices.length = 0;
    rows.challenge = { ...base, attempts: 4 };
    r = await TF.verify({ challenge, code: '000000' });
    assert.deepStrictEqual(r, { ok: false, error: 'Too many attempts' });
    assert.strictEqual(TF.isLocked('KIM@x.kr '), true, '대소문자·공백 무시');
    assert.strictEqual(notices.length, 1);
    assert.ok(notices[0][1].includes('김직원') && !notices[0][1].includes('000000'));
    rateLimit.reset();
    assert.strictEqual(TF.isLocked('kim@x.kr'), false);

    // 만료·없음·형식
    rows.challenge = { ...base, alive: 0 };
    assert.deepStrictEqual(await TF.verify({ challenge, code: '123456' }), { ok: false, error: 'Code expired' });
    rows.challenge = null;
    assert.deepStrictEqual(await TF.verify({ challenge, code: '123456' }), { ok: false, error: 'Code expired' });
    assert.deepStrictEqual(await TF.verify({ challenge: 'x', code: '123456' }), { ok: false, error: 'Code expired' });

    // 다시 받기 — 30초 안 Too soon, 5번 넘으면 Too many resends, 아니면 새 번호 DM
    rows.challenge = { ...base, since: 10, resend_count: 0 };
    assert.deepStrictEqual(await TF.resend(challenge), { ok: false, error: 'Too soon' });
    rows.challenge = { ...base, since: 40, resend_count: 5 };
    assert.deepStrictEqual(await TF.resend(challenge), { ok: false, error: 'Too many resends' });
    dms.length = 0;
    rows.challenge = { ...base, since: 40, resend_count: 1 };
    assert.deepStrictEqual(await TF.resend(challenge), { ok: true });
    assert.strictEqual(dms.length, 1);
    const upd = calls.find(c => /^UPDATE lk_login_challenge SET code_hash/.test(c.sql));
    assert.ok(upd && !JSON.stringify(upd.params).includes(dms[0][1].match(/\b(\d{6})\b/)[1]));
    rows.challenge = null;
    assert.deepStrictEqual(await TF.resend(challenge), { ok: false, error: 'Code expired' });

    // 믿는 기기: 그 계정의 기기 기록 + 기한 + 비밀번호 변경 뒤에 믿은 것
    const req = { headers: { cookie: 'hb_device=0f8fad5b-d9cb-469f-a165-70867728950e' } };
    rows.device = { ok: 1 };
    assert.strictEqual(await TF.isTrusted(req, user), true);
    const q = calls[calls.length - 1];
    assert.ok(/mb_no = \?/.test(q.sql) && /trusted_until > NOW\(\)/.test(q.sql) && q.params[0] === 7);
    rows.device = null;
    assert.strictEqual(await TF.isTrusted(req, user), false);
    assert.strictEqual(await TF.isTrusted({ headers: {} }, user), false, '기기 쿠키 없음');
    calls.length = 0;
    await TF.isTrusted(req, { ...user, pw_changed_at: new Date('2026-12-01T00:00:00Z') });
    assert.ok(calls[0].params.includes(Math.floor(Date.parse('2026-12-01T00:00:00Z') / 1000)), '비밀번호 변경 시각과 비교');

    console.log('checkTwoFactor: 모든 점검 통과');
    process.exit(0);
})().catch(e => {
    console.error(e);
    process.exit(1);
});
