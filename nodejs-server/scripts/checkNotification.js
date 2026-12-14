// 웹 알림 모델·저장 함수·API·크론 점검: node scripts/checkNotification.js  (pool 가짜 — SQL·파라미터만, DB 접속 없음)
const assert = require('assert');
const pool = require('../src/config/dbPromise');

const calls = [];
let answer = async () => [[]];
pool.query = async (sql, params) => {
    calls.push({ sql, params });
    return answer(sql, params);
};
const Notification = require('../src/models/notificationModel');
const { notify } = require('../src/utils/notify');

const who = (patch = {}) => ({ cpId: 3, mbNo: 7, admin: false, homepage: false, expense: false, workdoc: false, ...patch });
const last = () => calls[calls.length - 1];

(async () => {
    // ── 보이는 규칙 ──
    let v = Notification.visible(who());
    assert.ok(!/'admin'/.test(v.sql) && !/'homepage'/.test(v.sql) && !/'expense'/.test(v.sql) && !/'workdoc'/.test(v.sql), '권한 없으면 개인 알림만');
    assert.ok(/audience = 'user' AND n\.target_mb_no = \?/.test(v.sql));
    assert.deepStrictEqual(v.params, [7]);
    v = Notification.visible(who({ admin: true, homepage: true, expense: true, workdoc: true }));
    assert.ok(/audience = 'admin' AND n\.cp_id = \?/.test(v.sql), '관리자 알림은 같은 회사만');
    assert.ok(/audience = 'homepage' AND n\.cp_id IS NULL/.test(v.sql));
    assert.deepStrictEqual(v.params, [3, 3, 3, 7]);
    v = Notification.visible(who({ homepage: true }));
    assert.ok(/'homepage'/.test(v.sql) && !/'admin'/.test(v.sql));

    // ── 저장: INSERT IGNORE(dedupe), 길이 자르기, 앱 밖 주소 거절 ──
    calls.length = 0;
    await Notification.add({ cpId: null, audience: 'homepage', category: 'inquiry', title: 'a'.repeat(201), body: 'b', href: '/admin/homepage/inquiries?open=1', dedupeKey: null });
    assert.ok(/^INSERT IGNORE INTO lk_notification/.test(last().sql));
    assert.strictEqual(last().params.find(p => typeof p === 'string' && p.startsWith('aaa')).length, 200);
    calls.length = 0;
    await notify({ cpId: 3, audience: 'admin', category: 'system', title: 't', href: 'https://evil.example' });
    assert.strictEqual(calls.length, 0, '앱 밖 주소는 저장 안 함');
    await notify({ cpId: 3, audience: 'nobody', category: 'system', title: 't', href: '/a' });
    assert.strictEqual(calls.length, 0, '모르는 audience는 저장 안 함');

    // notify는 DB 오류에도 throw하지 않음
    answer = async () => {
        throw new Error('db down');
    };
    const origError = console.error;
    console.error = () => {};
    await notify({ cpId: 3, audience: 'admin', category: 'system', title: 't', href: '/admin/pending' });
    console.error = origError;
    answer = async () => [[]];

    // ── 목록·건수·읽음 ──
    answer = async sql => (/FROM lk_notification n/.test(sql) && /LIMIT/.test(sql) ? [[{ id: 9, category: 'pay', title: 't', body: '', href: '/x', created_at: 'c', read: 0 }]] : [[]]);
    const r = await Notification.list(who(), { category: 'pay', unread: true, before: 100, size: 20 });
    assert.ok(/created_at >= NOW\(\) - INTERVAL 30 DAY/.test(last().sql), '30일 안');
    assert.ok(/n\.category = \?/.test(last().sql) && /n\.id < \?/.test(last().sql) && /r\.mb_no IS NULL/.test(last().sql));
    assert.ok(/LIMIT 21/.test(last().sql), '더 있는지 보려고 1건 더');
    assert.strictEqual(r.hasMore, false);

    answer = async sql => (/^INSERT/.test(sql) ? [{ affectedRows: 0 }] : [[]]);
    assert.strictEqual(await Notification.markRead(who(), 5), false, '안 보이는 알림');
    assert.ok(/INSERT IGNORE INTO lk_notification_read/.test(calls[calls.length - 2].sql) && /SELECT/.test(calls[calls.length - 2].sql), '보이는 것만 읽음 처리');
    answer = async () => [{ affectedRows: 1 }];
    assert.strictEqual(await Notification.markRead(who(), 5), true);
    answer = async () => [[]];

    // ── API ──
    const ctrl = require('../src/controllers/notificationController');
    const call = async (fn, req) => {
        const res = { code: 200, headers: {} };
        res.status = c => ((res.code = c), res);
        res.json = b => ((res.body = b), res);
        res.set = (k, v) => ((res.headers[k] = v), res);
        await fn({ params: {}, query: {}, body: {}, userCpId: 3, userMbNo: 7, userRole: 'member', userHomepage: false, expenseApprover: false, workDoc: false, ...req }, res);
        return res;
    };
    for (const query of [{ category: 'x' }, { before: 'abc' }, { before: '0' }]) assert.deepStrictEqual((await call(ctrl.list, { query })).code, 400, JSON.stringify(query));
    answer = async sql => (/LIMIT/.test(sql) ? [[{ id: 9, category: 'pay', title: 't', body: '', href: '/x', created_sec: 1765700000, read: 1 }]] : [[]]);
    let res = await call(ctrl.list, { query: { category: 'pay', unread: '1' } });
    // 시각은 UNIX 초 → ISO(UTC) — 서버·DB 시간대 설정과 무관
    assert.deepStrictEqual(res.body, { items: [{ id: 9, category: 'pay', title: 't', body: '', href: '/x', createdAt: '2025-12-14T08:13:20.000Z', read: true }], hasMore: false });
    assert.strictEqual(res.headers['Cache-Control'], 'no-store');
    // 관리자면 권한 4개 모두 켜짐 → visible params에 회사 3번 3개
    await call(ctrl.list, { userRole: 'admin', expenseApprover: true, workDoc: true }); // requireAuth는 관리자에게 두 권한을 켬
    assert.deepStrictEqual(last().params, [7, 3, 3, 3, 7]);

    answer = async sql => (/^INSERT/.test(sql) ? [{ affectedRows: 0 }] : [[]]);
    res = await call(ctrl.read, { params: { id: '5' } });
    assert.deepStrictEqual([res.code, res.body.error], [404, 'Not found'], '남의 알림 읽음 → 404');
    assert.strictEqual((await call(ctrl.read, { params: { id: 'x' } })).code, 400);
    answer = async () => [{ affectedRows: 4 }];
    assert.deepStrictEqual((await call(ctrl.readAll, {})).body, { ok: true, count: 4 });
    answer = async () => [[{ category: 'pay', n: 2 }, { category: 'leave', n: 1 }]];
    assert.deepStrictEqual((await call(ctrl.unreadCount, {})).body, { count: 3, byCategory: { pay: 2, leave: 1 } });

    // ── 계약 만료 크론: D-60·30·7인 진행 중 계약만, 같은 날 두 번 돌려도 dedupe 키가 같음 ──
    const cron = require('../src/controllers/notificationCron');
    calls.length = 0;
    answer = async sql =>
        /FROM wk_site_contract/.test(sql) ? [[{ id: 4, cp_id: 3, company_name: '업체A', end_date: '2027-01-13', d: 30 }]] : [{ affectedRows: 1 }];
    await cron.contractAlerts('2026-12-14');
    await cron.contractAlerts('2026-12-14');
    const sel = calls.find(c => /FROM wk_site_contract/.test(c.sql));
    assert.ok(/status = 'run'/.test(sel.sql) && /IN \(60, 30, 7\)/.test(sel.sql));
    assert.deepStrictEqual(sel.params, ['2026-12-14']);
    const inserts = calls.filter(c => /INSERT IGNORE INTO lk_notification /.test(c.sql));
    assert.strictEqual(inserts.length, 2);
    assert.ok(inserts.every(c => c.params.includes('site-contract:4:2027-01-13:D-30')), 'dedupe 키');
    assert.ok(inserts[0].params.includes('workdoc') && inserts[0].params.includes(3));

    // 근태 알림: 이름·회사를 찾아 관리자 알림, 날짜 MM/DD
    const { notifyLeave } = require('../src/utils/notify');
    calls.length = 0;
    answer = async sql => (/FROM lk_user/.test(sql) ? [[{ user_name: '박OO', cp_id: 3 }]] : [{ affectedRows: 1 }]);
    await notifyLeave('a@x.kr', 'half', ['2026-12-24', '2026-12-26']);
    assert.ok(last().params.includes('반차 신청 · 박OO') && last().params.includes('12/24, 12/26') && last().params.includes('admin'));

    console.log('checkNotification: 모든 점검 통과');
})().catch(e => {
    console.error(e);
    process.exit(1);
});
