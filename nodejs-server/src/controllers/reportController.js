const Report = require('../models/reportModel');
const Homepage = require('../models/homepageModel');
const Admin = require('../models/adminModel');
const { validateReportRequest, sanitizeDraft } = require('../utils/reportValidation');
const { sanitizeCheck } = require('../utils/inquiryValidation');
const { escapeSlack } = require('../utils/slackEscape');
const slack = require('../utils/slack'); // 호출 시점 참조(점검 스크립트에서 가짜 교체)
const { notify } = require('../utils/notify'); // 웹 알림(실패해도 throw 없음)
const ReportSettings = require('../utils/reportSettings'); // 사이트 설정 › 무료 점검 · 리포트

// 개선안 리포트 — 공개 신청(linkbe.kr) · 관리(시안 15-4 목록 · 15-5 작성)
// 관리 권한은 '문의' 메뉴와 같음(routes에서 requireMenu('inquiries'))

const MIN_FILL_MS = 3000; // 이보다 빨리 내면 봇으로 봄(문의와 같음)
const RATE_WINDOW_MIN = 10;
const RATE_MAX = 3;
// 무료 점검 엔진은 linkbe.kr(Next) 안에 있음 → 같은 서버의 내부 주소로 '다시 진단'(바깥에서는 막힌 경로)
const LINKBE_INTERNAL_URL = process.env.LINKBE_INTERNAL_URL || 'http://127.0.0.1:3002';
const DRAFT_TIMEOUT_MS = 40000;

const fail = (res, code, error) => res.status(code).json({ error });
const positiveInt = v => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : null;
};
const handle = fn => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        console.error('report api error:', error.message);
        if (!res.headersSent) fail(res, 500, 'Server error');
    }
};
const actorNo = async req => (await Admin.findByUserId(req.userCpId, req.userId))?.mb_no ?? null;

// ── 공개: 신청 ── 스팸으로 보이면 저장·알림 없이 같은 성공 응답(문의와 같음)
exports.create = handle(async (req, res) => {
    const body = req.body || {};
    const ip = req.ip || '';
    const startedAt = Number(body.startedAt);
    const tooFast = !body.startedAt || !Number.isFinite(startedAt) || Date.now() - startedAt < MIN_FILL_MS;
    if (body.website || tooFast || (await Report.countRecentByIp(ip, RATE_WINDOW_MIN)) >= RATE_MAX) return res.json({ ok: true });
    // 사이트 설정에서 신청 받기를 끄면 linkbe.kr 버튼이 숨고, 남은 화면에서 내도 받지 않음
    const settings = await ReportSettings.get();
    if (!settings.requestOn) return fail(res, 403, 'Report closed');
    const input = validateReportRequest(body);
    if (input.error) return fail(res, 400, input.error);
    const v = input.value;
    const { id, code } = await Report.create({ ...v, ip, deadlineDays: settings.deadlineDays });

    // 알림 — 연락처는 넣지 않음(개인정보). 실패해도 신청은 성공
    await notify({ cpId: null, audience: 'inquiries', category: 'inquiry', title: `새 개선안 리포트 신청 · ${v.host}`, body: `${v.name}님 · ${code}`, href: `/admin/reports/${id}` });
    try {
        await slack.sendSlackMessage('#hibye-관리', `[개선안 리포트] ${escapeSlack(v.host)} ${escapeSlack(v.name)}님 · ${code} → https://hibye.kr/admin/reports/${id}`);
    } catch (error) {
        console.error('report slack notice failed:', error.message);
    }
    res.json({ ok: true });
    autoDraft(id); // 기다리지 않음(안에서 오류를 모두 잡음)
});

// ── 관리 ──
const parse = s => {
    try {
        return s ? JSON.parse(s) : null;
    } catch {
        return null;
    }
};

exports.list = handle(async (req, res) => {
    const group = Object.hasOwn(Report.GROUPS, req.query.group) ? req.query.group : null;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 50) : '';
    const me = req.query.assignee === 'me' ? await actorNo(req) : null;
    const assignee = req.query.assignee === 'none' ? 'none' : (me ?? positiveInt(req.query.assignee));
    const deadline = ['overdue', 'soon'].includes(req.query.deadline) ? req.query.deadline : null;
    const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : null;
    res.json(await Report.list({ group, q, assignee, deadline, days, page: positiveInt(req.query.page) || 1, size: req.query.all === '1' ? 1000 : 30 }));
});

exports.get = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    const row = id && (await Report.find(id));
    if (!row) return fail(res, 404, 'Not found');
    const { check_json: c, draft_json: d, ...rest } = row;
    res.json({ report: { ...rest, check: parse(c), draft: parse(d) } });
});

exports.listAssignees = handle(async (req, res) => res.json({ users: await Homepage.listAssignees(req.userCpId) }));

// 저장 — 상태·담당자·검수자·회사명·메모·초안. updatedAt이 화면을 연 때와 다르면 409(다른 사람이 먼저 저장)
exports.update = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    const row = id && (await Report.find(id));
    if (!row) return fail(res, 404, 'Not found');
    const b = req.body || {};
    const patch = {};
    if ('status' in b) {
        if (!Report.STATUSES.includes(b.status)) return fail(res, 400, 'Invalid field');
        patch.status = b.status;
    }
    const users = 'assignee' in b || 'reviewer' in b ? await Homepage.listAssignees(req.userCpId) : [];
    for (const k of ['assignee', 'reviewer']) {
        if (!(k in b)) continue;
        const mbNo = b[k] === null ? null : positiveInt(b[k]);
        if (b[k] !== null && (!mbNo || !users.some(u => u.mb_no === mbNo))) return fail(res, 400, 'Invalid field');
        patch[k] = mbNo;
    }
    if ('company' in b) patch.company = typeof b.company === 'string' ? b.company.trim().slice(0, 100) || null : null;
    if ('memo' in b) patch.memo = typeof b.memo === 'string' ? b.memo.slice(0, 5000) : null;
    if ('draft' in b) {
        const draft = b.draft === null ? null : sanitizeDraft(b.draft);
        if (b.draft !== null && !draft) return fail(res, 400, 'Invalid field');
        patch.draft = draft;
    }
    const expected = typeof b.updatedAt === 'string' ? b.updatedAt : null;
    if (!(await Report.update(id, patch, expected))) return fail(res, 409, 'Report changed');
    const fresh = await Report.find(id);
    res.json({ ok: true, updatedAt: fresh.updated_at });
    // 담당자로 지정되면 그 직원에게 웹 알림(자기 자신이면 생략)
    const actor = await actorNo(req);
    if (patch.assignee && patch.assignee !== actor && patch.assignee !== row.assignee) {
        await notify({ cpId: req.userCpId, audience: 'user', targetMbNo: patch.assignee, category: 'inquiry', title: '개선안 리포트 담당자로 지정됐어요', body: `${row.host} · ${row.code}`, href: `/admin/reports/${id}` });
    }
});

// 다시 진단 — linkbe.kr 내부 경로로 점검 + 자동 초안. 결과·초안을 저장하고 돌려줌
// keepDraft=1이면 초안은 그대로 두고 진단 결과만 바꿈(직원이 고친 내용 보호)
// 진단 실행 → { check, draft } 또는 { code, error }(422 사이트 못 읽음 · 502 진단 서버 연결 안 됨)
const fetchDraft = async siteUrl => {
    let data;
    try {
        const r = await fetch(`${LINKBE_INTERNAL_URL}/api/report-draft`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: siteUrl }),
            signal: AbortSignal.timeout(DRAFT_TIMEOUT_MS),
        });
        data = await r.json().catch(() => null);
        if (!r.ok) return { code: 422, error: data?.error || 'Diagnose failed' };
    } catch (error) {
        console.error('report diagnose failed:', error.message);
        return { code: 502, error: 'Diagnose unavailable' };
    }
    const check = sanitizeCheck(JSON.stringify(data?.check ?? null));
    const draft = sanitizeDraft(data?.draft);
    return check && draft ? { check, draft } : { code: 502, error: 'Diagnose unavailable' };
};
exports.fetchDraft = fetchDraft;

exports.diagnose = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    const row = id && (await Report.find(id));
    if (!row) return fail(res, 404, 'Not found');
    const out = await exports.fetchDraft(row.site_url);
    if (out.error) return fail(res, out.code, out.error);
    const { check, draft } = out;
    const keep = req.body?.keepDraft === true && row.draft_json;
    const patch = { check, ...(keep ? {} : { draft }), ...(row.status === 'received' || row.status === 'diagnosing' ? { status: 'writing' } : {}) };
    await Report.update(id, patch);
    const fresh = await Report.find(id);
    res.json({ check, draft: keep ? parse(fresh.draft_json) : draft, status: fresh.status, updatedAt: fresh.updated_at });
});

// 신청 직후 자동 초안 — 응답을 보낸 뒤 뒤에서(고객은 기다리지 않음). 상태는 '접수' 그대로(담당자가 아직 안 봄)
// 실패해도 그만 — 담당자가 작성 화면을 열면 초안이 없을 때 화면이 다시 진단함
const autoDraft = async id => {
    try {
        const row = await Report.find(id);
        if (!row || row.draft_json) return;
        const out = await exports.fetchDraft(row.site_url);
        if (out.error) return console.error(`report ${id} auto draft: ${out.error}`);
        await Report.update(id, { check: out.check, draft: out.draft });
    } catch (error) {
        console.error(`report ${id} auto draft failed:`, error.message);
    }
};

// 사이드바 배지(접수 건수)
exports.summary = handle(async (req, res) => res.json({ received: await Report.receivedCount() }));

// ── 고객 보기·발송(시안 15-5 'PDF 미리보기'·'고객에게 발송', PDF 시안 Doc_개선안리포트_PDF, 메일 시안 Mail 20) ──
// 리포트는 linkbe.kr/report/<토큰> 화면(인쇄하면 A4 PDF). 사용자 결정(견적 보내기와 같음): PDF 파일 대신 보기 링크
const SiteSetting = require('../models/siteSettingModel');
const mailer = require('../utils/mailer'); // 호출 시점 참조(점검 스크립트에서 가짜 교체)
const { reportMail } = require('../utils/reportMail');
const linkbeBase = () => (process.env.LINKBE_URL || (process.env.NODE_ENV === 'production' ? 'https://linkbe.kr' : 'http://localhost:3002')).replace(/\/+$/, '');
const TOKEN = /^[a-f0-9]{32}$/;
const DEFAULT_COMPANY = { name: '링크비', ceo: '조인호', bizNo: '347-47-00369', address: '서울특별시 영등포구 양평로22길 21, 710호', tel: '02-6925-1774', email: 'lkb@linkbe.kr' };
const companyInfo = async () => {
    const { company } = await SiteSetting.getAll().catch(() => ({ company: {} }));
    const pick = Object.fromEntries(Object.entries(company).filter(([, v]) => typeof v === 'string' && v));
    return { ...DEFAULT_COMPANY, ...pick };
};
// 리포트·메일 연락처(사이트 설정 › 무료 점검 · 리포트 — 대표 또는 담당자)
const contactOf = async row => {
    const [settings, company] = await Promise.all([ReportSettings.get(), companyInfo()]);
    const person = settings.contactMode === 'assignee' ? await Report.contactPerson(row.assignee) : null;
    return { settings, company, contact: ReportSettings.contactFor(settings, company, person) };
};

// PDF 미리보기 — 보기 링크 토큰을 만들고(한 번 만들면 그대로) 주소를 돌려줌. 보내기 전 담당자 확인용
exports.preview = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    const row = id && (await Report.find(id));
    if (!row) return fail(res, 404, 'Not found');
    const token = await Report.ensureToken(id);
    res.json({ url: `${linkbeBase()}/report/${token}` });
});

// 고객에게 발송 — 화면을 연 때(updatedAt)와 같은 내용일 때만(저장 안 한 내용·다른 사람 수정분이 나가지 않게)
// 메일을 먼저 보내고 성공했을 때만 발송 완료로(실패 502). 다시 보내도 됨(발송 시각만 바뀜, 상담 연결 상태는 유지)
exports.send = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    const row = id && (await Report.find(id));
    if (!row) return fail(res, 404, 'Not found');
    if (req.body?.updatedAt !== row.updated_at) return fail(res, 409, 'Report changed');
    const draft = parse(row.draft_json);
    const check = parse(row.check_json);
    if (!draft?.items?.length || !check) return fail(res, 400, 'Report not ready');
    const token = await Report.ensureToken(id);
    const { company, contact, settings } = await contactOf(row);
    const base = linkbeBase();
    const mail = reportMail({ name: row.name, host: row.host, total: check.total, potential: draft.potential, count: draft.items.length, viewUrl: `${base}/report/${token}`, consultUrl: `${base}/contact`, company, contact, senderName: settings.senderName });
    try {
        await mailer.sendMail({ to: row.email, ...mail, fromName: settings.senderName, replyTo: contact.email });
    } catch (error) {
        console.error('report send mail failed:', error.code || error.name);
        return fail(res, 502, 'Mail failed');
    }
    await Report.markSent(id);
    const fresh = await Report.find(id);
    res.json({ ok: true, status: fresh.status, sentAt: fresh.sent_at, updatedAt: fresh.updated_at });
    const who = (await Admin.findByUserId(req.userCpId, req.userId))?.user_name || '담당자';
    await slack.sendSlackMessage('#hibye-관리', `[개선안 리포트] ${escapeSlack(who)}님이 ${escapeSlack(row.host)} 리포트를 보냈어요 · ${row.code}`).catch(() => {});
});

// 공개: 고객 보기(linkbe.kr/report/<토큰>) — 연락처·메모·담당자 등은 빼고 리포트에 필요한 칸만
exports.publicView = handle(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex');
    const token = String(req.params.token || '');
    const row = TOKEN.test(token) && (await Report.findByToken(token));
    if (!row) return fail(res, 404, 'Not found');
    const { contact } = await contactOf(row);
    res.json({
        report: { code: row.code, host: row.host, siteUrl: row.site_url, company: row.company, sentAt: row.sent_at, check: parse(row.check_json), draft: parse(row.draft_json), contact: { label: contact.label, lines: contact.lines } },
    });
});
