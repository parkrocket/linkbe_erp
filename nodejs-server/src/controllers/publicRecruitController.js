// 채용 공개 API(linkbe.kr) — /api/public/homepage/jobs*, 로그인 없음
// 지원은 문의와 같은 스팸 방지(숨김 칸·작성 시간·IP 횟수 → 조용히 성공 응답) + 서류 검사(확장자·크기·파일 머리)
const Recruit = require('../models/recruitModel');
const { validateApplication } = require('../utils/recruitValidation');
const uploads = require('../utils/uploads'); // 호출 시점 참조 (점검 스크립트에서 가짜 교체)
const slack = require('../utils/slack'); // 호출 시점 참조
const { escapeSlack } = require('../utils/slackEscape');
const { notify } = require('../utils/notify');

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MIN_FILL_MS = 3000;
const RATE_WINDOW_MIN = 10;
const RATE_MAX = 5;

const notFound = res => res.status(404).json({ error: 'Not found' });
const idOf = v => (typeof v === 'string' && /^[1-9]\d{0,9}$/.test(v) ? Number(v) : null);
const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const handle = fn => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        console.error('public recruit error:', error.message);
        res.status(500).json({ error: 'Server error' });
    }
};

const listItem = j => ({ id: j.id, title: j.title, jobGroup: j.job_group, career: j.career, employmentType: j.employment_type, periodType: j.period_type, deadline: j.deadline });

exports.listJobs = handle(async (req, res) => res.json({ jobs: (await Recruit.publicJobs(kstToday())).map(listItem) }));

exports.getJob = handle(async (req, res) => {
    const id = idOf(req.params.id);
    const j = id && (await Recruit.publicJob(id, kstToday()));
    if (!j) return notFound(res);
    res.json({
        job: {
            ...listItem(j),
            duties: j.duties || '',
            requirements: j.requirements || '',
            preferred: j.preferred || '',
            conditions: j.conditions || '',
            stages: j.stages ? j.stages.split(',') : [],
            wantPortfolio: j.want_portfolio === 1,
            wantIntro: j.want_intro === 1,
        },
    });
});

exports.apply = handle(async (req, res) => {
    const id = idOf(req.params.id);
    const job = id && (await Recruit.publicJob(id, kstToday()));
    if (!job) return notFound(res);
    await receive(req, res, job);
});

// 인재풀 등록(새 linkbe.kr 채용 '맞는 공고가 없어도 괜찮아요') — 공고 없는 지원. 자기소개·포트폴리오 받음, 관심 분야·인재풀 동의 필수
exports.talentPool = handle(async (req, res) => {
    await receive(req, res, { id: null, title: '인재풀', want_intro: 1, want_portfolio: 1, pool: true });
});

// 지원·인재풀 공통 접수
async function receive(req, res, job) {
    const body = req.body || {};
    const clientIp = req.ip || '';

    // 스팸으로 보이면 저장·알림 없이 같은 성공 응답(봇에게 단서 주지 않음)
    const startedAt = Number(body.startedAt);
    const tooFast = !body.startedAt || !Number.isFinite(startedAt) || Date.now() - startedAt < MIN_FILL_MS;
    if (body.website || tooFast || (await Recruit.countRecentByIp(clientIp, RATE_WINDOW_MIN)) >= RATE_MAX) return res.json({ ok: true });

    const input = validateApplication(body, job);
    if (input.error) return res.status(400).json({ error: input.error });
    const resume = req.files?.resume ?? [];
    const extra = req.files?.files ?? [];
    if (resume.length !== 1) return res.status(400).json({ error: 'Resume required' });
    const all = [...resume, ...extra];
    const fileOk = f => f.size <= MAX_FILE_SIZE && uploads.ATTACHMENT_EXTS.includes(uploads.extOf(f.originalname)) && uploads.sniffAllowed(f.buffer, uploads.extOf(f.originalname));
    if (all.length > 3 || !all.every(fileOk)) return res.status(400).json({ error: 'Invalid file' });

    const stored = all.map(f => uploads.saveUpload(f, 'private'));
    try {
        await Recruit.createApplicationWithFiles({ jobId: job.id, ...input.value, ip: clientIp }, stored);
    } catch (error) {
        stored.forEach(f => uploads.removeUpload(f.storedName, 'private')); // DB 저장 실패 → 써 둔 파일 정리
        throw error;
    }
    res.json({ ok: true });

    // 알림은 응답 뒤 — 연락처·이메일은 넣지 않음(개인정보), 실패해도 지원은 저장됨
    const href = `/admin/recruit/applicants?job=${job.id ?? 'pool'}`;
    const what = job.pool ? `인재풀 등록(${input.value.interest})` : job.title;
    await slack.sendSlackMessage('#hibye-관리', `[채용 지원] ${escapeSlack(what)} — ${escapeSlack(input.value.name)}님 → https://hibye.kr${href}`).catch(() => {});
    await notify({ cpId: null, audience: 'recruit', category: 'recruit', title: `${job.pool ? '인재풀 등록' : '새 지원'} · ${input.value.name}`, body: what, href });
}
