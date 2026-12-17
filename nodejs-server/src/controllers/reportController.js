const Report = require('../models/reportModel');
const Homepage = require('../models/homepageModel');
const Admin = require('../models/adminModel');
const { validateReportRequest, sanitizeDraft } = require('../utils/reportValidation');
const { sanitizeCheck } = require('../utils/inquiryValidation');
const { escapeSlack } = require('../utils/slackEscape');
const slack = require('../utils/slack'); // 호출 시점 참조(점검 스크립트에서 가짜 교체)
const { notify } = require('../utils/notify'); // 웹 알림(실패해도 throw 없음)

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
    const input = validateReportRequest(body);
    if (input.error) return fail(res, 400, input.error);
    const v = input.value;
    const { id, code } = await Report.create({ ...v, ip });

    // 알림 — 연락처는 넣지 않음(개인정보). 실패해도 신청은 성공
    await notify({ cpId: null, audience: 'inquiries', category: 'inquiry', title: `새 개선안 리포트 신청 · ${v.host}`, body: `${v.name}님 · ${code}`, href: `/admin/reports/${id}` });
    try {
        await slack.sendSlackMessage('#hibye-관리', `[개선안 리포트] ${escapeSlack(v.host)} ${escapeSlack(v.name)}님 · ${code} → https://hibye.kr/admin/reports/${id}`);
    } catch (error) {
        console.error('report slack notice failed:', error.message);
    }
    res.json({ ok: true });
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
    const status = Report.STATUSES.includes(req.query.status) ? req.query.status : null;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 50) : '';
    const me = req.query.assignee === 'me' ? await actorNo(req) : null;
    const assignee = req.query.assignee === 'none' ? 'none' : (me ?? positiveInt(req.query.assignee));
    const deadline = ['overdue', 'soon'].includes(req.query.deadline) ? req.query.deadline : null;
    const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : null;
    res.json(await Report.list({ status, q, assignee, deadline, days, page: positiveInt(req.query.page) || 1, size: req.query.all === '1' ? 1000 : 30 }));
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
exports.diagnose = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    const row = id && (await Report.find(id));
    if (!row) return fail(res, 404, 'Not found');
    let data;
    try {
        const r = await fetch(`${LINKBE_INTERNAL_URL}/api/report-draft`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: row.site_url }),
            signal: AbortSignal.timeout(DRAFT_TIMEOUT_MS),
        });
        data = await r.json().catch(() => null);
        if (!r.ok) return fail(res, 422, data?.error || 'Diagnose failed');
    } catch (error) {
        console.error('report diagnose failed:', error.message);
        return fail(res, 502, 'Diagnose unavailable');
    }
    const check = sanitizeCheck(JSON.stringify(data?.check ?? null));
    const draft = sanitizeDraft(data?.draft);
    if (!check || !draft) return fail(res, 502, 'Diagnose unavailable');
    const keep = req.body?.keepDraft === true && row.draft_json;
    const patch = { check, ...(keep ? {} : { draft }), ...(row.status === 'received' || row.status === 'diagnosing' ? { status: 'writing' } : {}) };
    await Report.update(id, patch);
    const fresh = await Report.find(id);
    res.json({ check, draft: keep ? parse(fresh.draft_json) : draft, status: fresh.status, updatedAt: fresh.updated_at });
});

// 사이드바 배지(접수 건수)
exports.summary = handle(async (req, res) => res.json({ received: await Report.receivedCount() }));
