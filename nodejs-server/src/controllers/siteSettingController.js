// 사이트 설정(회사 정보·검색 노출) — 관리 GET/POST /api/admin/site-settings(관리자), 공개 GET /api/public/homepage/site
const SiteSetting = require('../models/siteSettingModel');
const { validateSettings } = require('../utils/siteSettingValidation');
const { publicFileUrl } = require('../utils/uploads');
const slack = require('../utils/slack'); // 호출 시점 참조(점검에서 가짜 교체)
const User = require('../models/userModel');
const { escapeSlack } = require('../utils/slackEscape');
const ReportSettings = require('../utils/reportSettings'); // 무료 점검 · 리포트(34-2)

const handle = fn => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        console.error('site setting error:', error.message);
        res.status(500).json({ error: 'Server error' });
    }
};

exports.get = handle(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await SiteSetting.getAll());
});

exports.save = handle(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const checked = validateSettings(req.body);
    if (checked.error) return res.status(400).json({ error: checked.error });
    const { company, seo } = checked.value;
    const ids = [...new Set(Object.values(seo).map(p => p.imageFileId).filter(Boolean))];
    const ok = await SiteSetting.publicFileIds(ids);
    if (ids.some(id => !ok.includes(id))) return res.status(400).json({ error: 'Invalid seo image' });
    await SiteSetting.save('company', company, req.userId);
    await SiteSetting.save('seo', seo, req.userId);
    res.json({ ok: true });
    // 기록 — 바꾼 값은 넣지 않음(공개 정보지만 Slack에 남길 필요 없음)
    const who = await User.findByEmailAsync(req.userId).catch(() => null);
    await slack.sendSlackMessage('#hibye-관리', `${escapeSlack(who?.user_name || '관리자')}님이 사이트 설정(회사 정보·검색 노출)을 바꿨어요`).catch(() => {});
});

// linkbe.kr용 — 빈 값은 빼고 이미지 id는 주소로. 바꾼 사람·시각은 내보내지 않음
exports.publicSite = handle(async (req, res) => {
    const [{ company, seo }, report] = await Promise.all([SiteSetting.getAll(), ReportSettings.get()]);
    const pick = o => Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'string' && v));
    res.json({
        company: pick(company),
        // 무료 점검(linkbe-web api/check)·리포트 신청 버튼 — 숫자·켜짐만
        check: { reportOn: report.requestOn, deadlineDays: report.deadlineDays, perDay: report.checkPerDay, cacheHours: report.checkCacheHours },
        seo: Object.fromEntries(
            Object.entries(seo).map(([page, p]) => [page, { ...pick({ title: p.title, description: p.description }), ...(p.imageFileId ? { imageUrl: publicFileUrl(p.imageFileId) } : {}) }]),
        ),
    });
});

// ── 무료 점검 · 리포트(시안 34-2) — GET/POST /api/admin/report-settings(사이트 설정 권한) ──
// 화면 미리보기용으로 회사 정보(이름·이메일·전화)를 같이 줌
exports.getReport = handle(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { company } = await SiteSetting.getAll();
    res.json({ settings: await ReportSettings.get(), defaults: ReportSettings.DEFAULTS, company: { name: company.name || '링크비', email: company.email || 'lkb@linkbe.kr', tel: company.tel || '02-6925-1774' } });
});
exports.saveReport = handle(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const checked = ReportSettings.validate(req.body);
    if (checked.error) return res.status(400).json({ error: checked.error });
    await SiteSetting.save('report', checked.value, req.userId);
    ReportSettings.clear();
    res.json({ ok: true, settings: checked.value });
    const who = await User.findByEmailAsync(req.userId).catch(() => null);
    await slack.sendSlackMessage('#hibye-관리', `${escapeSlack(who?.user_name || '관리자')}님이 사이트 설정(무료 점검 · 리포트)을 바꿨어요`).catch(() => {});
});
