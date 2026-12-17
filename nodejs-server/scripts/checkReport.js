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
const RS = require('../src/utils/reportSettings');
let rs = { ...RS.DEFAULTS };
RS.get = async () => rs;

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

    // ── 상태 3단계 — 예전 값은 읽을 때 맞춤 ──
    assert.deepStrictEqual(Report.STATUSES, ['active', 'sent', 'consulted']);
    assert.deepStrictEqual(['received', 'writing', 'review', 'done', 'sent', 'consulted'].map(Report.normStatus), ['active', 'active', 'active', 'consulted', 'sent', 'consulted']);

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
    assert.deepStrictEqual([res.code, res.body], [200, { ok: true, code: 'LB-RPT-20261217-0001' }]);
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

    // ── 신청 직후 자동 초안(뒤에서) — 초안이 없을 때만, 상태는 접수 그대로 ──
    const realFind = Report.find;
    const realUpdate = Report.update;
    let autoPatch = null;
    Report.find = async () => ({ id: 9, site_url: 'https://example.co.kr/path', draft_json: null, status: 'received' });
    Report.update = async (id, patch) => ((autoPatch = patch), true);
    ctrl.fetchDraft = async url => (url === 'https://example.co.kr/path' ? { check: { total: 57 }, draft: { items: [{ label: 'a' }] } } : { code: 422, error: 'x' });
    res = await call(ctrl.create, { body: form });
    await new Promise(r => setTimeout(r, 20));
    assert.deepStrictEqual(Object.keys(autoPatch).sort(), ['check', 'draft'], '초안·진단만 저장(상태 안 바꿈)');
    autoPatch = null;
    Report.find = async () => ({ id: 9, site_url: 'x', draft_json: '{}', status: 'writing' });
    res = await call(ctrl.create, { body: form });
    await new Promise(r => setTimeout(r, 20));
    assert.strictEqual(autoPatch, null, '이미 초안 있으면 안 건드림');
    Report.find = realFind;
    Report.update = realUpdate;

    // ── 초안: 요약·채점 칸 ──
    const d2 = sanitizeDraft({ items: [], summary: { good: '잘함', leak: 5 }, scoring: { seo: 'x'.repeat(500) } });
    assert.deepStrictEqual(d2.summary, { good: '잘함', leak: '', risk: '' });
    assert.strictEqual(d2.scoring.seo.length, 400);

    // ── 미리보기·발송·고객 보기 ──
    const mailer = require('../src/utils/mailer');
    const SiteSetting = require('../src/models/siteSettingModel');
    SiteSetting.getAll = async () => ({ company: { tel: '02-1111-2222', email: '' } });
    const mails = [];
    mailer.sendMail = async m => mails.push(m);
    const TOK = 'a'.repeat(32);
    const draftJson = JSON.stringify({ potential: 85, items: [{ label: 'x' }, { label: 'y' }] });
    let row = { id: 5, code: 'LB-RPT-1', host: 'ex<b>.kr', name: '홍<i>', email: 'h@ex.kr', phone: '010-1-2', status: 'review', updated_at: '2026-12-17 10:00:00', check_json: JSON.stringify({ total: 57 }), draft_json: draftJson, site_url: 'https://ex.kr', company: null, sent_at: null, memo: '비밀' };
    let sent = 0;
    Report.find = async () => row;
    Report.ensureToken = async () => TOK;
    Report.markSent = async () => sent++;
    Report.findByToken = async t => (t === TOK ? row : null);
    const adminReq = { params: { id: '5' }, userCpId: 1, userId: 'a' };
    res = await call(ctrl.preview, adminReq);
    assert.strictEqual(res.body.url, `http://localhost:3002/report/${TOK}`);
    res = await call(ctrl.send, { ...adminReq, body: { updatedAt: 'old' } });
    assert.deepStrictEqual([res.code, mails.length], [409, 0], '저장 안 한 화면이면 안 보냄');
    res = await call(ctrl.send, { ...adminReq, body: { updatedAt: row.updated_at } });
    assert.deepStrictEqual([res.code, sent, mails.length], [200, 1, 1]);
    const m = mails[0];
    assert.strictEqual(m.to, 'h@ex.kr');
    assert.ok(m.subject.includes('ex<b>.kr') && m.html.includes('ex&lt;b&gt;.kr') && m.html.includes('홍&lt;i&gt;님') && !m.html.includes('<i>'), '메일 HTML 이스케이프');
    assert.ok(m.html.includes(`/report/${TOK}`) && m.html.includes('02-1111-2222') && m.html.includes('lkb@linkbe.kr'), '보기 링크·회사 정보(빈 값은 기본값)');
    assert.ok(m.html.includes('>85<') && m.html.includes('2개'), '점수·항목 수');
    mailer.sendMail = async () => {
        throw new Error('smtp');
    };
    sent = 0;
    res = await call(ctrl.send, { ...adminReq, body: { updatedAt: row.updated_at } });
    assert.deepStrictEqual([res.code, sent], [502, 0], '메일 실패면 발송 완료로 안 바꿈');
    row = { ...row, draft_json: JSON.stringify({ items: [] }) };
    res = await call(ctrl.send, { ...adminReq, body: { updatedAt: row.updated_at } });
    assert.strictEqual(res.code, 400, '수정안 없으면 못 보냄');
    row = { ...row, draft_json: draftJson };
    const pub = async token => {
        const r2 = { code: 200, body: null, headersSent: false, headers: {} };
        r2.status = c => ((r2.code = c), r2);
        r2.json = b => ((r2.body = b), (r2.headersSent = true), r2);
        r2.set = (k, v) => (r2.headers[k] = v);
        await ctrl.publicView({ params: { token } }, r2);
        return r2;
    };
    res = await pub(TOK);
    assert.deepStrictEqual(Object.keys(res.body.report).sort(), ['check', 'code', 'company', 'contact', 'draft', 'host', 'sentAt', 'siteUrl'], '고객 연락처·메모 없음');
    assert.deepStrictEqual(res.body.report.contact, { label: '링크비', lines: ['lkb@linkbe.kr', '02-1111-2222'] }, '대표 연락처(회사 정보 전화)');
    assert.strictEqual(res.headers['X-Robots-Tag'], 'noindex');
    assert.strictEqual((await pub('b'.repeat(32))).code, 404);
    assert.strictEqual((await pub('../x')).code, 404);

    // ── 사이트 설정 › 무료 점검 · 리포트 ──
    const good = { ...RS.DEFAULTS, show: { ...RS.DEFAULTS.show } };
    assert.ok(RS.validate(good).value);
    for (const bad of [{ contactMode: 'x' }, { email: 'nope' }, { senderName: 'a"<b>' }, { deadlineDays: 0 }, { checkPerDay: 0 }, { checkCacheHours: 200 }, { show: { name: true } }, { requestOn: 'yes' }])
        assert.ok(RS.validate({ ...good, ...bad }).error, JSON.stringify(bad));
    const company = { name: '링크비', email: 'lkb@linkbe.kr', tel: '02-1' };
    const person = { user_name: '박지훈', user_id: 'park@linkbe.kr', user_phone: '010-9', position: '팀장' };
    assert.deepStrictEqual(RS.contactFor(good, company, person), { label: '링크비', lines: ['lkb@linkbe.kr', '02-1'], email: 'lkb@linkbe.kr' }, '대표 모드');
    const asg = { ...good, contactMode: 'assignee', show: { name: true, title: true, email: true, tel: false, mobile: true } };
    assert.deepStrictEqual(RS.contactFor(asg, company, person), { label: '박지훈 팀장', lines: ['park@linkbe.kr', '010-9'], email: 'park@linkbe.kr' }, '담당자 모드');
    assert.strictEqual(RS.contactFor(asg, company, null).label, '링크비', '담당자 없으면 대표');
    // 신청 받기 끄면 403, 발송 기한은 설정값으로
    rs = { ...RS.DEFAULTS, requestOn: false };
    res = await call(ctrl.create, { body: form });
    assert.deepStrictEqual([res.code, res.body], [403, { error: 'Report closed' }]);
    rs = { ...RS.DEFAULTS, deadlineDays: 3 };
    created = null;
    res = await call(ctrl.create, { body: form });
    assert.strictEqual(created.deadlineDays, 3);
    // 담당자 모드 발송 — 보내는 이름·답장 주소·서명
    rs = { ...asg, senderName: '링크비 AI팀' };
    Report.contactPerson = async () => person;
    mailer.sendMail = async m => mails.push(m);
    mails.length = 0;
    row = { ...row, assignee: 7 };
    res = await call(ctrl.send, { ...adminReq, body: { updatedAt: row.updated_at } });
    assert.strictEqual(res.code, 200);
    assert.deepStrictEqual([mails[0].fromName, mails[0].replyTo], ['링크비 AI팀', 'park@linkbe.kr']);
    assert.ok(mails[0].html.includes('링크비 AI팀') && mails[0].html.includes('park@linkbe.kr · 010-9'), '서명·담당자 연락처');
    rs = { ...RS.DEFAULTS };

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
