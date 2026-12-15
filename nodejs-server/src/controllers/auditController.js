// 계정·권한 › 변경 기록(피그마 36) GET /api/admin/audit?kind=&actor=&days= — 최고 관리자만(routes/admin.js requireAdmin)
const Audit = require('../models/auditModel');

const DAYS = [7, 30, 90, 365];

exports.list = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const { kind = 'all', actor, days = '30' } = req.query;
    const d = Number(days);
    const who = actor ? Number(actor) : null;
    if ((kind !== 'all' && !Audit.KINDS.includes(kind)) || !DAYS.includes(d) || (actor && !(Number.isInteger(who) && who > 0))) return res.status(400).json({ error: 'invalid' });
    try {
        res.json(await Audit.list(req.userCpId, { kinds: kind === 'all' ? Audit.KINDS : [kind], actor: who, days: d }));
    } catch (e) {
        console.error('audit list failed:', e.message);
        res.status(500).json({ error: 'Database query error' });
    }
};
