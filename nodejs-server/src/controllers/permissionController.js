// 계정·권한 API — 관리 /api/admin/permissions/*(최고 관리자만, index.js에서 requireAdmin), 직원 /api/permissions/*(로그인)
// 설계: docs/superpowers/specs/2026-12-15-accounts-permissions-design.md
const Permission = require('../models/permissionModel');
const Admin = require('../models/adminModel');
const { MENUS, FIXED, SUPER_ONLY, cleanGroupPerms, cleanOverride, effectivePerms, rank, can } = require('../utils/permissions');
const { kstToday } = require('../utils/profileValidation');
const { notify } = require('../utils/notify');
const { escapeSlack } = require('../utils/slackEscape');
const slack = require('../utils/slack'); // 호출 시점 참조 (점검 스크립트에서 가짜 교체)

const fail = (res, code, error) => res.status(code).json({ error });
const NAME_MAX = 40;
const REASON_MAX = 200;
const positiveId = v => (/^[1-9]\d{0,9}$/.test(String(v)) ? Number(v) : null);
const groupName = v => (typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= NAME_MAX ? v.trim() : null);
const LABEL = Object.fromEntries(MENUS.map(m => [m.key, m.label]));

const handle = fn => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        await fn(req, res);
    } catch (e) {
        if (e.status) return fail(res, e.status, e.message);
        console.error('permission api error:', e.message);
        if (!res.headersSent) fail(res, 500, 'Database query error');
    }
};

const actorOf = async req => {
    const me = await Admin.findByUserId(req.userCpId, req.userId);
    return { userId: req.userId, mbNo: me?.mb_no ?? 0, name: me?.user_name ?? '관리자' };
};
const record = (actor, summary) => slack.sendSlackMessage('#hibye-관리', `🔐 ${escapeSlack(actor.name)}님이 ${escapeSlack(summary)}`).catch(() => {});

// 개별 조정 수 — 묶음 기본값보다 높이면 +, 낮추거나 빼면 −
function overrideCounts(groupPerms, override) {
    const base = effectivePerms({ isSuper: false, groups: groupPerms, override: null });
    let extra = 0;
    let removed = 0;
    for (const [k, v] of Object.entries(override ?? {})) {
        const o = v === 'none' ? 0 : rank(v);
        if (o > rank(base[k])) extra++;
        else if (o < rank(base[k])) removed++;
    }
    return { extra, removed };
}

// ── 계정 ──
exports.listAccounts = handle(async (req, res) => {
    const [accounts, groups] = await Promise.all([Permission.listAccounts(req.userCpId), Permission.listGroups(req.userCpId)]);
    const byId = Object.fromEntries(groups.map(g => [g.id, g.perms]));
    const basePerms = groups.filter(g => g.kind === 'base').map(g => g.perms);
    res.json({
        users: accounts.map(a => {
            const { extra, removed } = overrideCounts([...basePerms, ...a.groupIds.map(id => byId[id] ?? {})], a.override);
            return { ...a, extraCount: extra, removedCount: removed };
        }),
    });
});

exports.getAccount = handle(async (req, res) => {
    const mbNo = positiveId(req.params.mbNo);
    const a = mbNo && (await Permission.getAccount(req.userCpId, mbNo));
    if (!a) return fail(res, 404, 'Not found');
    const groups = await Permission.listGroups(req.userCpId);
    const perms = effectivePerms({ isSuper: a.isSuper, groups: groups.filter(g => g.kind === 'base' || a.groupIds.includes(g.id)).map(g => g.perms), override: a.override });
    res.json({ user: a, perms });
});

// 기록 한 줄 — '이하이 권한: 묶음 인사·콘텐츠 · 디자인, 개별 +2 −1' / '최고 관리자로 지정·해제'
function summarize(groupsById) {
    return (name, before, after) => {
        if (before.isSuper !== after.isSuper) return `${name}님을 최고 관리자${after.isSuper ? '로 지정' : '에서 해제'}했어요`;
        const names = after.groupIds.map(id => groupsById[id]?.name).filter(Boolean);
        const { extra, removed } = overrideCounts(
            [...Object.values(groupsById).filter(g => g.kind === 'base'), ...after.groupIds.map(id => groupsById[id] ?? {})].map(g => g.perms ?? {}),
            after.override,
        );
        const tf = before.twoFactor !== after.twoFactor ? `, 2단계 인증 ${after.twoFactor ? '켬' : '끔'}` : '';
        return `${name}님 권한을 바꿨어요: 묶음 ${names.join('·') || '기본만'}, 개별 +${extra} −${removed}${tf}`;
    };
}

exports.saveAccount = handle(async (req, res) => {
    const mbNo = positiveId(req.params.mbNo);
    if (!mbNo) return fail(res, 404, 'Not found');
    const { groupIds, override, isSuper, twoFactor, updatedAt } = req.body || {};
    const ids = Array.isArray(groupIds) && groupIds.every(id => positiveId(id)) ? groupIds.map(Number) : null;
    const ov = cleanOverride(override ?? {});
    if (!ids || !ov || typeof isSuper !== 'boolean' || typeof twoFactor !== 'boolean' || !(updatedAt === null || typeof updatedAt === 'string')) return fail(res, 400, 'invalid');
    const [actor, groups] = await Promise.all([actorOf(req), Permission.listGroups(req.userCpId)]);
    const summary = await Permission.saveAccount(req.userCpId, actor, mbNo, { groupIds: ids, override: ov, isSuper, twoFactor, updatedAt }, summarize(Object.fromEntries(groups.map(g => [g.id, g]))));
    await record(actor, summary);
    res.json({ ok: true });
});

// ── 묶음 ──
exports.listGroups = handle(async (req, res) => {
    res.json({ groups: await Permission.listGroups(req.userCpId) });
});

exports.createGroup = handle(async (req, res) => {
    const name = groupName(req.body?.name);
    const perms = cleanGroupPerms(req.body?.perms ?? {});
    if (!name || !perms) return fail(res, 400, 'invalid');
    const actor = await actorOf(req);
    const id = await Permission.createGroup(req.userCpId, actor.mbNo, { name, perms });
    await record(actor, `권한 묶음 '${name}'을 만들었어요`);
    res.json({ id });
});

exports.updateGroup = handle(async (req, res) => {
    const id = positiveId(req.params.id);
    if (!id) return fail(res, 404, 'Not found');
    const body = req.body || {};
    const name = body.name === undefined ? undefined : groupName(body.name);
    const perms = body.perms === undefined ? undefined : cleanGroupPerms(body.perms);
    if (name === null || perms === null || (name === undefined && perms === undefined) || typeof body.updatedAt !== 'string') return fail(res, 400, 'invalid');
    const actor = await actorOf(req);
    const next = await Permission.updateGroup(req.userCpId, actor.mbNo, id, { name, perms, updatedAt: body.updatedAt });
    await record(actor, `권한 묶음 '${next.name}'을 바꿨어요`);
    res.json({ ok: true });
});

exports.deleteGroup = handle(async (req, res) => {
    const id = positiveId(req.params.id);
    if (!id) return fail(res, 404, 'Not found');
    const actor = await actorOf(req);
    const name = await Permission.deleteGroup(req.userCpId, actor.mbNo, id);
    await record(actor, `권한 묶음 '${name}'을 지웠어요`);
    res.json({ ok: true });
});

// ── 직원: 권한 없음 화면 ──
const requestable = menu => typeof menu === 'string' && Object.hasOwn(LABEL, menu) && !FIXED.includes(menu) && menu !== SUPER_ONLY;

// 그 메뉴를 주는 묶음 이름(안내 문구용)
exports.groupsFor = handle(async (req, res) => {
    if (!requestable(req.params.menu)) return fail(res, 400, 'invalid');
    res.json({ groups: await Permission.groupNamesFor(req.userCpId, req.params.menu) });
});

// 권한 요청 — 최고 관리자에게 웹 알림 + #hibye-관리. 같은 사람·같은 메뉴는 하루 1번
exports.request = handle(async (req, res) => {
    const { menu } = req.body || {};
    if (!requestable(menu)) return fail(res, 400, 'invalid');
    if (can(req.perms, menu)) return fail(res, 400, 'Already');
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, REASON_MAX) : '';
    const me = await Admin.findByUserId(req.userCpId, req.userId);
    if (!me) return fail(res, 404, 'Not found');
    const isNew = await notify({
        cpId: req.userCpId,
        audience: 'accounts',
        category: 'system',
        title: `권한 요청 · ${me.user_name}`,
        body: `${LABEL[menu]}${reason ? ` — ${reason}` : ''}`,
        href: `/admin/accounts?open=${me.mb_no}`,
        dedupeKey: `perm-req:${me.mb_no}:${menu}:${kstToday()}`,
    });
    if (isNew) await slack.sendSlackMessage('#hibye-관리', `🙋 ${escapeSlack(me.user_name)}님이 '${LABEL[menu]}' 권한을 요청했어요${reason ? `: ${escapeSlack(reason)}` : ''}`).catch(() => {});
    res.json({ ok: true, sentAt: new Date().toISOString() });
});
