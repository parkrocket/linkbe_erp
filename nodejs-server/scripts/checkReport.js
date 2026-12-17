// 개선안 리포트 점검: node scripts/checkReport.js  (모델·Slack·알림 가짜 — DB 없이)
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
process.env.SLACK_BOT_TOKEN = 'xoxb-test-invalid';
const assert = require('assert');
const { addBusinessDays, kstToday } = require('../src/utils/businessDays');
const { validateReportRequest, sanitizeDraft } = require('../src/utils/reportValidation');

const slack = require('../src/utils/slack');
let notices = [];
slack.sendSlackMessage = async (channel, text) => notices.push({ channel, text });
// 웹 알림 가짜 — require.cache 교체(직접 대입은 컨트롤러가 이미 꺼낸 함수라 안 먹음)
const notifyPath = require.resolve('../src/utils/notify');
require.cache[notifyPath] = { id: notifyPath, filename: notifyPath, loaded: true, exports: { notify: async n => notices.push({ web: n }) } };
const Report = require('../src/models/reportModel');
let created = null;
let recent = 0;
Report.countRecentByIp = async () => recent;
Report.create = async v => ((created = v), { id: 9, code: 'LB-RPT-20261217-0001', deadline: '2026-12-24' });
const ctrl = require('../src/controllers/reportController');

const call = async (fn, req) => {
    const res = { code: 200, body: null, headersSent: false };
    res.status = c => ((res.code = c), res);
    res.json = b => ((res.body = b), (res.headersSent = true), res);
    await fn({ ip: '1.2.3.4', ...req }, res);
    return res;
};
const form = { site: 'Example.co.kr/path', name: ' 홍길동 ', phone: '010-1234-5678', email: 'a@b.co', agree: '1', marketing: '1', website: '', startedAt: String(Date.now() - 10000) };

(async () => {
    // ── 영업일: 주말·공휴일 건너뜀 ──
    assert.strictEqual(addBusinessDays('2026-12-17', 5), '2026-12-24', '목 + 5영업일 = 다음 주 목');
    assert.strictEqual(addBusinessDays('2026-12-18', 1), '2026-12-21', '금 + 1 = 월');
    assert.strictEqual(addBusinessDays('2026-12-21', 5, new Set(['2026-12-25'])), '2026-12-29', '성탄절 건너뜀');
    assert.match(kstToday(), /^\d{4}-\d{2}-\d{2}$/);

    // ── 신청 검증 ──
    const ok = validateReportRequest(form).value;
    assert.deepStrictEqual([ok.siteUrl, ok.host, ok.name, ok.marketing, ok.check], ['https://example.co.kr/path', 'example.co.kr', '홍길동', true, null]);
    const bad = [
        [{ site: '' }, 'Invalid site'],
        [{ site: 'localhost' }, 'Invalid site'],
        [{ site: 'javascript:alert(1)' }, 'Invalid site'],
        [{ site: 'https://u:p@a.com' }, 'Invalid site'],
        [{ name: '' }, 'Invalid name'],
        [{ phone: '12' }, 'Invalid phone'],
        [{ email: '' }, 'Invalid email'], // 리포트를 메일로 보내므로 필수
        [{ agree: '' }, 'Agreement required'],
    ];
    for (const [patch, error] of bad) assert.deepStrictEqual(validateReportRequest({ ...form, ...patch }), { error }, JSON.stringify(patch));
    // 점검 요약 — 같은 사이트일 때만 붙임, 깨지면 없는 것으로(신청은 받음)
    const snap = { url: 'https://example.co.kr/', host: 'example.co.kr', total: 57, grade: 'C', scores: {}, counts: {}, items: [], bots: [], top: [] };
    assert.strictEqual(validateReportRequest({ ...form, check: JSON.stringify(snap) }).value.check.total, 57);
    assert.strictEqual(validateReportRequest({ ...form, check: JSON.stringify({ ...snap, host: 'other.kr' }) }).value.check, null, '다른 사이트 결과는 버림');
    assert.strictEqual(validateReportRequest({ ...form, check: '{broken' }).value.check, null);

    // ── 초안 정리 ──
    const d = sanitizeDraft({ potential: 85, items: [{ priority: '긴급', label: 'a', fix: 'b', extra: 1 }, { priority: '아무거나', label: 'c' }], code: { jsonld: 'x' }, copy: [{ label: '제목', now: '가', next: '나' }] });
    assert.strictEqual(d.potential, 85);
    assert.deepStrictEqual(d.items.map(i => [i.priority, i.page]), [['긴급', '전체'], ['권장', '전체']], '모르는 우선순위는 권장, 페이지 기본 전체');
    assert.strictEqual(d.items[0].extra, undefined);
    assert.strictEqual(d.code.robots, '');
    assert.strictEqual(sanitizeDraft({ potential: 101 }).potential, null);
    assert.strictEqual(sanitizeDraft('x'), null);

    // ── 공개 신청 ──
    let res = await call(ctrl.create, { body: form });
    assert.deepStrictEqual([res.code, res.body], [200, { ok: true }]);
    assert.strictEqual(created.host, 'example.co.kr');
    assert.strictEqual(created.ip, '1.2.3.4');
    assert.ok(notices.some(n => n.channel === '#hibye-관리' && n.text.includes('LB-RPT-20261217-0001')), 'Slack 알림');
    assert.ok(notices.some(n => n.web?.href === '/admin/reports/9'), '웹 알림');
    assert.ok(!JSON.stringify(notices).includes('010-1234-5678'), '알림에 연락처 없음');
    // 봇(너무 빠름·숨김 칸)·잦은 신청은 저장 없이 같은 성공 응답
    for (const body of [{ ...form, website: 'x' }, { ...form, startedAt: String(Date.now()) }]) {
        created = null;
        res = await call(ctrl.create, { body });
        assert.deepStrictEqual([res.body, created], [{ ok: true }, null]);
    }
    recent = 3;
    created = null;
    res = await call(ctrl.create, { body: form });
    assert.deepStrictEqual([res.body, created], [{ ok: true }, null], '10분 3건 넘으면 조용히 무시');
    recent = 0;
    res = await call(ctrl.create, { body: { ...form, email: 'x' } });
    assert.deepStrictEqual([res.code, res.body], [400, { error: 'Invalid email' }]);

    // ── 마감 하루 전 알림 ──
    const { remindDeadlines } = require('../src/controllers/reportCron');
    let asked = null;
    Report.nextBusinessDay = async today => ({ next: today === '2026-12-18' ? '2026-12-21' : '2026-12-18', isHoliday: false });
    Report.dueOn = async date => ((asked = date), [{ id: 3, code: 'LB-RPT-1', host: 'a<b>.kr', assignee: 7, assignee_name: '김', cp_id: 1 }, { id: 4, code: 'LB-RPT-2', host: 'c.kr', assignee: null, assignee_name: null, cp_id: null }]);
    notices = [];
    assert.strictEqual(await remindDeadlines('2026-12-18'), 2, '금요일 → 다음 영업일(월) 마감');
    assert.strictEqual(asked, '2026-12-21');
    const msg = notices.find(n => n.channel === '#hibye-관리').text;
    assert.ok(msg.includes('a&lt;b&gt;.kr') && msg.includes('담당자 미배정'), 'Slack 이스케이프·미배정 표시');
    assert.deepStrictEqual(notices.filter(n => n.web).map(n => n.web.targetMbNo), [7], '담당자 있는 건만 웹 알림');
    notices = [];
    assert.strictEqual(await remindDeadlines('2026-12-19'), 0, '토요일엔 안 보냄');
    assert.strictEqual(notices.length, 0);

    console.log('checkReport ✅');
})().catch(e => {
    console.error('checkReport 실패 ❌', e.message);
    process.exit(1);
});
