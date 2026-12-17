// 사이트 설정(회사 정보·검색 노출) 점검: node scripts/checkSiteSetting.js  (pool 가짜 — DB 접속 없음)
const assert = require('assert');
const pool = require('../src/config/dbPromise');

const calls = [];
let answer = async () => [[]];
pool.query = async (sql, params) => (calls.push({ sql, params }), answer(sql, params));
// Slack 가짜(실제 전송 금지) — require.cache 교체
const slackPath = require.resolve('../src/utils/slack');
const sent = [];
require.cache[slackPath] = { id: slackPath, filename: slackPath, loaded: true, exports: { sendSlackMessage: async (ch, t) => sent.push([ch, t]) } };

const { validateSettings, SEO_PAGES } = require('../src/utils/siteSettingValidation');
const ctrl = require('../src/controllers/siteSettingController');

const call = async (fn, req) => {
    const res = { code: 200, headers: {} };
    res.status = c => ((res.code = c), res);
    res.json = b => ((res.body = b), res);
    res.set = (k, v) => ((res.headers[k] = v), res);
    await fn({ body: {}, query: {}, params: {}, userId: 'admin@x.kr', userRole: 'admin', ...req }, res);
    return res;
};
const COMPANY = { name: ' 링크비 ', ceo: '조인호', bizNo: '347-47-00369', mailOrderNo: '', address: '서울', tel: '02-6925-1774', fax: '', email: 'lkb@linkbe.kr', hours: '평일 10:00 - 17:00', privacyOfficer: '' };

(async () => {
    // ── 검증 ──
    assert.ok(SEO_PAGES.includes('main') && SEO_PAGES.includes('recruit') && !SEO_PAGES.includes('estimate'));
    let v = validateSettings({ company: COMPANY, seo: { main: { title: ' 링크비 ', description: '설명', imageFileId: 3 }, about: { title: '', description: '', imageFileId: null } } });
    assert.strictEqual(v.value.company.name, '링크비');
    assert.deepStrictEqual(v.value.seo.main, { title: '링크비', description: '설명', imageFileId: 3 });
    assert.ok(!('about' in v.value.seo), '빈 페이지는 저장 안 함');
    for (const [body, error] of [
        [{ company: { ...COMPANY, name: 'a'.repeat(201) }, seo: {} }, 'Invalid company'],
        [{ company: { ...COMPANY, extra: 'x' }, seo: {} }, 'Invalid company'],
        [{ company: COMPANY, seo: { estimate: { title: 'a' } } }, 'Invalid seo page'],
        [{ company: COMPANY, seo: { main: { title: 'a'.repeat(61) } } }, 'Invalid seo title'],
        [{ company: COMPANY, seo: { main: { description: 'a'.repeat(151) } } }, 'Invalid seo description'],
        [{ company: COMPANY, seo: { main: { imageFileId: 'x' } } }, 'Invalid seo image'],
    ])
        assert.deepStrictEqual(validateSettings(body), { error }, error);

    // ── 관리 API ──
    answer = async sql => (/FROM hp_site_setting/.test(sql) ? [[{ skey: 'company', value: JSON.stringify({ name: '링크비' }) }]] : [[]]);
    let res = await call(ctrl.get, {});
    assert.deepStrictEqual(res.body.company.name, '링크비');
    assert.deepStrictEqual(res.body.seo, {});
    assert.strictEqual(res.headers['Cache-Control'], 'no-store');

    // 공유 이미지는 공개 파일만 — 비공개(문의 첨부 등) id면 400
    answer = async sql => (/FROM hp_file/.test(sql) ? [[]] : [{ affectedRows: 1 }]);
    res = await call(ctrl.save, { body: { company: COMPANY, seo: { main: { title: 't', description: '', imageFileId: 9 } } } });
    assert.deepStrictEqual([res.code, res.body.error], [400, 'Invalid seo image']);
    assert.ok(/visibility = 'public'/.test(calls.find(c => /FROM hp_file/.test(c.sql)).sql));

    // 저장: 두 키 upsert, 바꾼 사람, Slack 기록(값은 넣지 않음)
    calls.length = 0;
    sent.length = 0;
    answer = async sql => (/FROM hp_file/.test(sql) ? [[{ id: 9 }]] : [{ affectedRows: 1 }]);
    res = await call(ctrl.save, { body: { company: COMPANY, seo: { main: { title: 't', description: '', imageFileId: 9 } } } });
    assert.deepStrictEqual(res.body, { ok: true });
    const upserts = calls.filter(c => /INSERT INTO hp_site_setting/.test(c.sql));
    assert.strictEqual(upserts.length, 2);
    assert.ok(upserts.every(c => /ON DUPLICATE KEY UPDATE/.test(c.sql) && c.params.includes('admin@x.kr')));
    assert.ok(sent[0][0] === '#hibye-관리' && !sent[0][1].includes('6925'));

    // ── 공개 API: 빈 값 빼고, 이미지는 주소로, 바꾼 사람 없음 ──
    answer = async () => [
        [
            { skey: 'company', value: JSON.stringify({ ...COMPANY, name: '링크비', fax: '' }) },
            { skey: 'seo', value: JSON.stringify({ main: { title: 't', description: '', imageFileId: 9 } }) },
        ],
    ];
    res = await call(ctrl.publicSite, {});
    assert.ok(!('fax' in res.body.company), '빈 칸 제외');
    assert.deepStrictEqual(res.body.seo.main, { title: 't', imageUrl: '/node/api/public/homepage/files/9' });
    assert.ok(!JSON.stringify(res.body).includes('admin@x.kr'));

    // 깨진 JSON이 있어도 공개 API는 빈 값으로(사이트가 깨지지 않게)
    answer = async () => [[{ skey: 'company', value: '{broken' }]];
    res = await call(ctrl.publicSite, {});
    assert.deepStrictEqual(res.body, { company: {}, check: { reportOn: true, deadlineDays: 5, perDay: 30, cacheHours: 0 }, seo: {} });

    console.log('checkSiteSetting: 모든 점검 통과');
})().catch(e => {
    console.error(e);
    process.exit(1);
});
