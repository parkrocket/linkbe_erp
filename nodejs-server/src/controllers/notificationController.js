// 웹 알림 API /api/notifications — 로그인한 직원 본인 기준(보이는 규칙은 notificationModel.visible)
const Notification = require('../models/notificationModel');

const CATEGORIES = ['inquiry', 'leave', 'pay', 'contract', 'system', 'recruit'];
const fail = (res, code, error) => res.status(code).json({ error });
const positiveId = v => (typeof v === 'string' && /^[1-9]\d{0,9}$/.test(v) ? Number(v) : null);

// requireAuth가 매 요청 DB에서 읽은 권한으로 '나'를 만듦
const whoOf = req => {
    const admin = req.userRole === 'admin';
    return { cpId: req.userCpId, mbNo: req.userMbNo, admin, homepage: admin || req.userHomepage === true, expense: req.expenseApprover === true, workdoc: req.workDoc === true };
};

const handle = fn => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        await fn(req, res);
    } catch (e) {
        console.error('notification api error:', e.message);
        fail(res, 500, 'Notification failed');
    }
};

exports.list = handle(async (req, res) => {
    const { category, unread, before } = req.query;
    if (category !== undefined && !CATEGORIES.includes(category)) return fail(res, 400, 'Invalid category');
    const beforeId = before === undefined ? null : positiveId(before);
    if (before !== undefined && !beforeId) return fail(res, 400, 'Invalid before');
    const r = await Notification.list(whoOf(req), { category: category ?? null, unread: unread === '1', before: beforeId });
    res.json({
        items: r.items.map(x => ({ id: x.id, category: x.category, title: x.title, body: x.body, href: x.href, createdAt: new Date(Number(x.created_sec) * 1000).toISOString(), read: Boolean(Number(x.read)) })),
        hasMore: r.hasMore,
    });
});

exports.unreadCount = handle(async (req, res) => res.json(await Notification.unreadCount(whoOf(req))));

exports.read = handle(async (req, res) => {
    const id = positiveId(req.params.id);
    if (!id) return fail(res, 400, 'Invalid id');
    if (!(await Notification.markRead(whoOf(req), id))) return fail(res, 404, 'Not found');
    res.json({ ok: true });
});

exports.readAll = handle(async (req, res) => res.json({ ok: true, count: await Notification.markAllRead(whoOf(req)) }));
