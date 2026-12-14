// 채용 관리 API /api/admin/recruit/* — 관리자 또는 홈페이지 권한(requireHomepage, index.js)
const path = require('path');
const Recruit = require('../models/recruitModel');
const Homepage = require('../models/homepageModel'); // 호출 시점 참조(점검에서 가짜 교체)
const { validateJob, STAGES, STATUSES } = require('../utils/recruitValidation');
const uploads = require('../utils/uploads'); // 호출 시점 참조

const fail = (res, code, error) => res.status(code).json({ error });
const idOf = v => (typeof v === 'string' && /^[1-9]\d{0,9}$/.test(v) ? Number(v) : null);
const idList = v => (Array.isArray(v) && v.length > 0 && v.length <= 200 && v.every(x => Number.isInteger(x) && x > 0) ? v : null);
const handle = fn => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        await fn(req, res);
    } catch (error) {
        console.error('admin recruit error:', error.message);
        fail(res, 500, 'Server error');
    }
};

const toJob = j => ({
    id: j.id,
    title: j.title,
    jobGroup: j.job_group,
    career: j.career,
    employmentType: j.employment_type,
    duties: j.duties || '',
    requirements: j.requirements || '',
    preferred: j.preferred || '',
    conditions: j.conditions || '',
    periodType: j.period_type,
    deadline: j.deadline,
    autoClose: j.auto_close === 1,
    stages: j.stages ? j.stages.split(',') : [],
    wantPortfolio: j.want_portfolio === 1,
    wantIntro: j.want_intro === 1,
    notifyEmail: j.notify_email,
    status: j.status,
    publishedAt: j.published_at,
    ...(j.applicant_count !== undefined ? { applicantCount: Number(j.applicant_count), reviewCount: Number(j.review_count) } : {}),
});

// ── 공고 ──
exports.listJobs = handle(async (req, res) => {
    const jobs = (await Recruit.listJobs()).map(toJob);
    const counts = { all: jobs.length, open: 0, closed: 0, draft: 0 };
    jobs.forEach(j => (counts[j.status] += 1));
    res.json({ jobs, counts });
});

exports.getJob = handle(async (req, res) => {
    const id = idOf(req.params.id);
    const j = id && (await Recruit.getJob(id));
    if (!j) return fail(res, 404, 'Not found');
    res.json({ job: toJob(j) });
});

// 새 공고(POST /jobs)·수정(POST /jobs/:id) — body.publish가 true면 게시
exports.saveJob = handle(async (req, res) => {
    const id = req.params.id === undefined ? null : idOf(req.params.id);
    if (req.params.id !== undefined && !id) return fail(res, 404, 'Not found');
    const checked = validateJob(req.body);
    if (checked.error) return fail(res, 400, checked.error);
    const saved = await Recruit.saveJob(id, checked.value, req.body?.publish === true);
    if (!saved) return fail(res, 404, 'Not found');
    res.json({ id: saved });
});

exports.setStatus = handle(async (req, res) => {
    const ids = idList(req.body?.ids);
    const { status } = req.body || {};
    if (!ids || !STATUSES.includes(status) || status === 'draft') return fail(res, 400, 'Invalid status');
    res.json({ ok: true, count: await Recruit.setStatus(ids, status) });
});

exports.reorder = handle(async (req, res) => {
    const ids = idList(req.body?.ids);
    if (!ids) return fail(res, 400, 'Invalid order');
    await Recruit.reorder(ids);
    res.json({ ok: true });
});

exports.deleteJob = handle(async (req, res) => {
    const id = idOf(req.params.id);
    if (!id) return fail(res, 404, 'Not found');
    const r = await Recruit.deleteJob(id);
    if (r === 'has_applicants') return fail(res, 409, 'Has applicants');
    if (r !== 'ok') return fail(res, 404, 'Not found');
    res.json({ ok: true });
});

// ── 지원자 ──
exports.listApplicants = handle(async (req, res) => {
    const id = idOf(req.params.id);
    if (!id) return fail(res, 404, 'Not found');
    const rows = await Recruit.listApplicants(id);
    res.json({
        applicants: rows.map(a => ({
            id: a.id,
            name: a.name,
            careerNote: a.career_note,
            stage: a.stage,
            fileCount: Number(a.file_count),
            createdAt: new Date(Number(a.created_sec) * 1000).toISOString(),
        })),
    });
});

exports.getApplicant = handle(async (req, res) => {
    const id = idOf(req.params.id);
    const a = id && (await Recruit.getApplicant(id));
    if (!a) return fail(res, 404, 'Not found');
    res.json({
        applicant: {
            id: a.id,
            jobId: a.job_id,
            name: a.name,
            email: a.email,
            phone: a.phone,
            careerNote: a.career_note,
            intro: a.intro || '',
            portfolioUrl: a.portfolio_url || '',
            stage: a.stage,
            adminMemo: a.admin_memo || '',
            createdAt: new Date(Number(a.created_sec) * 1000).toISOString(),
            files: a.files.map(f => ({ id: f.id, name: f.original_name, size: f.size })),
        },
    });
});

exports.moveStage = handle(async (req, res) => {
    const id = idOf(req.params.id);
    const { from, to } = req.body || {};
    if (!id || !STAGES.includes(from) || !STAGES.includes(to) || from === to) return fail(res, 400, 'Invalid stage');
    if (!(await Recruit.moveStage(id, from, to))) return fail(res, 409, 'Stage changed');
    res.json({ ok: true });
});

exports.saveMemo = handle(async (req, res) => {
    const id = idOf(req.params.id);
    const memo = typeof req.body?.memo === 'string' ? req.body.memo.replace(/\r\n?/g, '\n').trim() : null;
    if (!id || memo === null || memo.length > 5000) return fail(res, 400, 'Invalid memo');
    if (!(await Recruit.saveMemo(id, memo))) return fail(res, 404, 'Not found');
    res.json({ ok: true });
});

exports.deleteApplicant = handle(async (req, res) => {
    const id = idOf(req.params.id);
    const names = id && (await Recruit.deleteApplicant(id));
    if (!names) return fail(res, 404, 'Not found');
    names.forEach(n => uploads.removeUpload(n, 'private')); // 행은 이미 지움 — 파일 삭제 실패는 서버 기록만
    res.json({ ok: true });
});

// 서류 내려받기 — 그 지원자의 비공개 파일만
exports.downloadFile = handle(async (req, res) => {
    const id = idOf(req.params.id);
    const fileId = idOf(req.params.fileId);
    const file = id && fileId && (await Homepage.findFile(fileId));
    if (!file || file.visibility !== 'private' || file.owner_type !== 'applicant' || file.owner_id !== id || !uploads.isStoredName(file.stored_name)) {
        return fail(res, 404, 'Not found');
    }
    res.set('X-Content-Type-Options', 'nosniff');
    res.download(path.join(uploads.uploadDir('private'), file.stored_name), file.original_name);
});

exports.summary = handle(async (req, res) => res.json({ reviewCount: await Recruit.reviewCount() }));
