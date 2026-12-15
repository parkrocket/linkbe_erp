// 통합 검색 API 점검: node scripts/checkSearch.js  (pool 가짜 — SQL·파라미터·권한별 묶음만 확인, DB 접속 없음)
const assert = require('assert');
const pool = require('../src/config/dbPromise');

const calls = [];
// 테이블마다 가짜 결과 — 목록 쿼리(LIMIT)와 건수 쿼리(COUNT) 구분
const ROWS = {
    hp_inquiry: [{ id: 1, kind: 'qna', name: '김OO', company: '법무법인 OO', status: 'new', md: '11-19', phone: '010', email: 'a@x' }],
    wk_contract: [{ id: 2, doc_no: '20261119000000', company_name: '법무법인 OO', project_name: '리뉴얼' }],
    hp_order: [{ id: 3, order_no: 'LB1', product_title: '서버 운용', buyer_name: '홍OO', amount: 1000, status: 'paid' }],
    hp_member: [{ id: 4, login_id: 'lawfirm', name: '법무법인 OO', status: 'active' }],
    wk_client: [{ id: 5, name: '법무법인 OO', kind: 'client' }],
    lk_user: [{ mb_no: 6, user_name: '법무OO', dept_name: '개발', user_status: 'approved' }],
};
pool.query = async (sql, params) => {
    calls.push({ sql, params });
    const table = Object.keys(ROWS).find(t => sql.includes(`FROM ${t}`));
    if (!table) throw new Error(`unexpected sql ${sql}`);
    return /COUNT\(\*\)/.test(sql) ? [[{ n: 7 }]] : [ROWS[table]];
};
const Search = require('../src/models/searchModel');
const ctrl = require('../src/controllers/searchController');

const call = async req => {
    const res = { code: 200, headers: {} };
    res.status = c => ((res.code = c), res);
    res.json = b => ((res.body = b), res);
    res.set = (k, v) => ((res.headers[k] = v), res);
    await ctrl.search({ query: {}, userCpId: 3, userRole: 'member', perms: {}, ...req }, res);
    return res;
};

(async () => {
    // 검색어 길이: trim 후 2~50자
    for (const q of [undefined, 'a', ' a ', 'a'.repeat(51), ['ab', 'cd']]) assert.deepStrictEqual([(await call({ query: { q } })).code, (await call({ query: { q } })).body.error], [400, 'Invalid query'], String(q));

    // LIKE 와일드카드 이스케이프 — '%'·'_'만 넣어도 전체가 걸리지 않게
    assert.strictEqual(Search.likeOf('50%_a'), '%50\\%\\_a%');
    assert.strictEqual(Search.likeOf('a\\b'), '%a\\\\b%');

    // 권한 없음 → 묶음 없음, 쿼리도 없음
    calls.length = 0;
    let res = await call({ query: { q: '법무' } });
    assert.deepStrictEqual([res.code, res.body.groups], [200, []]);
    assert.strictEqual(calls.length, 0);
    assert.strictEqual(res.headers['Cache-Control'], 'no-store');

    // 문의·개인결제 권한 → 문의·결제·고객
    res = await call({ query: { q: '법무' }, perms: { inquiries: 'view', shop: 'view' } });
    assert.deepStrictEqual(res.body.groups.map(g => g.key), ['inquiries', 'orders', 'members']);

    // 견적·거래처 권한 → 견적·거래처 (회사 범위)
    calls.length = 0;
    res = await call({ query: { q: '법무' }, perms: { contracts: 'view', clients: 'view' } });
    assert.deepStrictEqual(res.body.groups.map(g => g.key), ['contracts', 'clients']);
    for (const c of calls) {
        assert.ok(/cp_id = \?/.test(c.sql), c.sql);
        assert.strictEqual(c.params[0], 3);
    }

    // 최고 관리자 → 여섯 묶음 전부, 순서 고정
    calls.length = 0;
    res = await call({ query: { q: ' 법무 ' }, perms: require('../src/utils/permissions').effectivePerms({ isSuper: true }) });
    assert.deepStrictEqual(res.body.groups.map(g => g.key), ['inquiries', 'contracts', 'orders', 'members', 'clients', 'staff']);
    assert.ok(calls.every(c => c.params.includes('%법무%')), '검색어는 trim 후 LIKE');
    assert.ok(calls.filter(c => !/COUNT/.test(c.sql)).every(c => /LIMIT 5/.test(c.sql)), '묶음마다 5건');
    const staffSql = calls.find(c => c.sql.includes('FROM lk_user')).sql;
    assert.ok(/cp_id = \?/.test(staffSql), '직원은 같은 회사만');

    // 항목 모양·이동 주소·건수
    const by = Object.fromEntries(res.body.groups.map(g => [g.key, g]));
    assert.strictEqual(by.inquiries.total, 7);
    assert.deepStrictEqual(by.inquiries.items[0], { id: 1, title: '법무법인 OO / 김OO', sub: '11-19 · 1:1 문의', badge: '신규', href: '/admin/homepage/inquiries?open=1' });
    assert.strictEqual(by.contracts.items[0].href, '/work/contracts/2');
    assert.strictEqual(by.orders.items[0].href, '/admin/homepage/orders?open=3');
    assert.strictEqual(by.orders.items[0].badge, '입금 완료');
    assert.strictEqual(by.members.items[0].href, '/admin/homepage/customers');
    assert.strictEqual(by.clients.items[0].href, '/work/clients/5');
    assert.deepStrictEqual(by.staff.items[0], { id: 6, title: '법무OO', sub: '개발', badge: '재직', href: '/admin/members' });

    // 민감한 칸은 응답에 없음(가짜 문의 행에 phone·email이 있어도)
    const json = JSON.stringify(res.body);
    for (const word of ['phone', 'email', 'birth', 'secret', 'memo', '010']) assert.ok(!json.includes(word), word);

    // DB 오류 → 500(내용 숨김)
    pool.query = async () => {
        throw new Error('db down');
    };
    res = await call({ query: { q: '법무' }, perms: { inquiries: 'view' } });
    assert.deepStrictEqual([res.code, res.body.error], [500, 'Search failed']);

    console.log('checkSearch: 모든 점검 통과');
})().catch(e => {
    console.error(e);
    process.exit(1);
});
