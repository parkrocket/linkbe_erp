// 로그인 보호 설정 — GET/POST /api/admin/login-protect (관리자만, routes/admin.js가 requireAdmin 뒤)
const LoginProtect = require('../utils/loginProtect');
const SiteSetting = require('../models/siteSettingModel');
const User = require('../models/userModel');
const slack = require('../utils/slack'); // 호출 시점 참조(점검에서 가짜 교체)
const { escapeSlack } = require('../utils/slackEscape');

exports.get = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await LoginProtect.settings());
};

exports.save = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const checked = LoginProtect.validate(req.body);
    if (checked.error) return res.status(400).json({ error: checked.error });
    try {
        await SiteSetting.save('login_protect', checked.value, req.userId);
    } catch (e) {
        console.error('login protect save:', e.message);
        return res.status(500).json({ error: 'Server error' });
    }
    LoginProtect._clearCache(); // 이 서버는 바로, (pm2 1개 전제)
    res.json({ ok: true });
    const who = await User.findByEmailAsync(req.userId).catch(() => null);
    const v = checked.value;
    const summary = `자동 차단 ${v.autoBlock ? `켬(${v.windowMin}분 ${v.maxFails}회 → ${v.blockMin}분)` : '끔'}, 새 기기 알림 ${v.newDeviceAlert ? '켬' : '끔'}`;
    await slack.sendSlackMessage('#hibye-관리', `${escapeSlack(who?.user_name || '관리자')}님이 로그인 보호 설정을 바꿨어요 — ${summary}`).catch(() => {});
};
