const Admin = require('../models/adminModel');
const Balance = require('../models/balanceModel');
const BalanceLog = require('../models/balanceLog');
const { validateAdjust } = require('../utils/balanceValidation');
const { validateProfile, isDateIn } = require('../utils/profileValidation');
const Apply = require('../models/applyModel');
const Org = require('../models/orgModel');
const { escapeSlack } = require('../utils/slackEscape');
const { can } = require('../utils/permissions');
const { notify } = require('../utils/notify');
const slack = require('../utils/slack'); // 호출 시점 참조 (점검 스크립트에서 가짜 교체)

// 관리자 API — requireAuth(승인·상태 확인) + requireAdmin 뒤에서만 호출됨
// 대상은 항상 요청자와 같은 회사(req.userCpId)

const STATUSES = ['pending', 'approved', 'rejected', 'inactive'];

// 허용되는 상태 전이 (스펙 5장)
const TRANSITIONS = {
    pending: ['approved', 'rejected'],
    approved: ['inactive'],
    inactive: ['approved'],
    rejected: ['approved'],
};

// Slack 기록 문구용 동작 이름
const STATUS_ACTION = { approved: '승인', rejected: '거절', inactive: '비활성화' };

const fail = (res, code, error) => res.status(code).json({ error });

// URL의 직원 번호 — 양의 정수가 아니면 null
const parseMbNo = value => {
    const mbNo = Number(value);
    return Number.isInteger(mbNo) && mbNo > 0 ? mbNo : null;
};

// 대상 조회 + 공통 검사(번호 형식, 같은 회사, 자기 자신)
async function loadTarget(req, res) {
    const mbNo = parseMbNo(req.params.mbNo);
    if (!mbNo) return fail(res, 404, 'User not found') && null;
    const target = await Admin.findByMbNo(req.userCpId, mbNo);
    if (!target) return fail(res, 404, 'User not found') && null;
    if (target.user_id === req.userId) return fail(res, 409, 'Cannot change yourself') && null;
    return target;
}

// 이 변경으로 '승인된 관리자'가 0명이 되는지
async function removesLastAdmin(cpId, target) {
    const isApprovedAdmin = target.user_role === 'admin' && target.user_status === 'approved';
    return isApprovedAdmin && (await Admin.countApprovedAdmins(cpId)) <= 1;
}

async function record(req, target, action) {
    const actor = await Admin.findByUserId(req.userCpId, req.userId);
    const actorName = actor ? actor.user_name : req.userId;
    await slack.sendSlackMessage('#hibye-관리', `${escapeSlack(actorName)}님이 ${escapeSlack(target.user_name)}님을 ${action}했어요`);
}

const handle = fn => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        // 모델의 상태 코드 오류(BalanceError)는 그대로, 나머지는 500
        if (error.status) return fail(res, error.status, error.message);
        console.error('admin api error:', error.message);
        if (!res.headersSent) fail(res, 500, 'Database query error');
    }
};

exports.listUsers = handle(async (req, res) => {
    const { status } = req.query;
    if (status && !STATUSES.includes(status)) return fail(res, 400, 'Invalid status');
    res.json({ users: await Admin.listUsers(req.userCpId, status) });
});

// 대시보드 기념일 — 입사일·생일(월-일)만. 개인정보라 관리자 API에서만, 저장하지 않게 no-store
exports.anniversaries = handle(async (req, res) => {
    const rows = await Admin.listAnniversaries(req.userCpId);
    res.set('Cache-Control', 'no-store').json({
        users: rows.map(r => ({ mbNo: r.mb_no, name: r.user_name, deptId: r.dept_id, joinDate: r.user_doe, birthMd: r.birth_md })),
    });
});

exports.summary = handle(async (req, res) => {
    res.json({ pendingCount: can(req.perms, 'pending') ? await Admin.pendingCount(req.userCpId) : 0 });
});

exports.changeStatus = handle(async (req, res) => {
    const target = await loadTarget(req, res);
    if (!target) return;
    const { status } = req.body;
    if (!(TRANSITIONS[target.user_status] || []).includes(status)) return fail(res, 400, 'Invalid transition');
    // 가입 승인·거절은 '가입 승인' 수정, 비활성화·다시 활성화는 '직원' 수정
    const menu = target.user_status === 'pending' ? 'pending' : 'members';
    if (!can(req.perms, menu, 'edit')) return res.status(403).json({ error: 'No permission', menu });
    if (status !== 'approved' && (await removesLastAdmin(req.userCpId, target))) return fail(res, 409, 'Last admin');

    await Admin.updateStatus(target.mb_no, status);
    // inactive/rejected → approved는 '다시 활성화', pending → approved는 '승인'
    const action = status === 'approved' && target.user_status !== 'pending' ? '다시 활성화' : STATUS_ACTION[status];
    await record(req, target, action);
    res.json({ ok: true });
});

// 승인 안 된 가입 신청(대기·거절) 완전 삭제 — 승인된 직원은 지울 수 없음(근태·장부 등 기록 보존, 비활성화로 대신)
exports.deleteApplicant = handle(async (req, res) => {
    const target = await loadTarget(req, res);
    if (!target) return;
    if (!['pending', 'rejected'].includes(target.user_status)) return fail(res, 409, 'Not applicant');
    if (!(await Admin.deleteApplicant(req.userCpId, target.mb_no))) return fail(res, 409, 'Not applicant');
    await record(req, target, '가입 신청 삭제');
    res.json({ ok: true });
});

// ── 연차·휴가 조정 (관리자 2단계) ──
exports.listBalances = handle(async (req, res) => {
    res.json({ users: await Balance.listApproved(req.userCpId) });
});

exports.adjustBalances = handle(async (req, res) => {
    const input = validateAdjust(req.body);
    if (input.error) return fail(res, 400, input.error);

    const actor = await Admin.findByUserId(req.userCpId, req.userId);
    const { changed } = await Balance.adjust({ cpId: req.userCpId, actorMbNo: actor.mb_no, ...input });

    // 기록은 커밋 후 — Slack 실패가 이미 저장된 조정을 실패처럼 보이게 하지 않도록
    try {
        await slack.sendSlackMessage(
            '#hibye-관리',
            `${escapeSlack(actor.user_name)}님이 연차·휴가를 조정했어요 (${changed}명) — 사유: ${escapeSlack(input.reason)}`,
        );
    } catch (error) {
        console.error('balance slack notice failed:', error.message);
    }
    res.json({ ok: true, changed });
});

exports.balanceLogs = handle(async (req, res) => {
    const mbNo = parseMbNo(req.params.mbNo);
    if (!mbNo || !(await Balance.exists(req.userCpId, mbNo))) return fail(res, 404, 'User not found');
    res.json({ logs: await BalanceLog.listByMember(req.userCpId, mbNo) });
});

// ── 직원 상세·인사 정보 ──
// 입력 키 → [DB 칸, Slack 기록용 이름]
const PROFILE_FIELDS = {
    name: ['user_name', '이름'],
    phone: ['user_phone', '연락처'],
    doe: ['user_doe', '입사일'],
    gender: ['user_gender', '성별'],
    birth: ['user_birth', '생년월일'],
    deptId: ['dept_id', '부서'],
    positionId: ['position_id', '직급'],
    employmentType: ['employment_type', '고용형태'],
};

exports.getUser = handle(async (req, res) => {
    const mbNo = parseMbNo(req.params.mbNo);
    const user = mbNo && (await Admin.findDetail(req.userCpId, mbNo));
    if (!user) return fail(res, 404, 'User not found');
    res.json({ user });
});

// 관리자 본인 정보도 수정 가능 (상태·권한과 달리 잠김 위험 없음)
exports.updateProfile = handle(async (req, res) => {
    const mbNo = parseMbNo(req.params.mbNo);
    const target = mbNo && (await Admin.findDetail(req.userCpId, mbNo));
    if (!target) return fail(res, 404, 'User not found');

    const input = validateProfile(req.body);
    if (input.error) return fail(res, 400, input.error);
    const v = input.value;
    // 부서·직급은 같은 회사 목록에 있는 번호만
    if (v.deptId && !(await Org.exists(req.userCpId, 'departments', v.deptId))) return fail(res, 400, 'Invalid department');
    if (v.positionId && !(await Org.exists(req.userCpId, 'positions', v.positionId))) return fail(res, 400, 'Invalid position');

    const changed = Object.entries(PROFILE_FIELDS).filter(([key, [column]]) => (target[column] ?? null) !== v[key]);
    if (!changed.length) return res.json({ ok: true });

    await Admin.updateProfile(req.userCpId, mbNo, v);
    // 기록에는 바뀐 항목 이름만 (생년월일 등 값은 넣지 않음 — 개인정보)
    try {
        const actor = await Admin.findByUserId(req.userCpId, req.userId);
        const labels = changed.map(([, [, label]]) => label).join('·');
        await slack.sendSlackMessage('#hibye-관리', `${escapeSlack(actor.user_name)}님이 ${escapeSlack(target.user_name)}님 정보를 수정했어요 (${labels})`);
    } catch (error) {
        console.error('profile slack notice failed:', error.message);
    }
    res.json({ ok: true });
});

// ── 조직(부서·직급) 목록 ──
const ORG_NAME_MAX = 50;
const orgName = value => (typeof value === 'string' && value.trim().length >= 1 && value.trim().length <= ORG_NAME_MAX ? value.trim() : null);
// kind는 고정 표에 있는 것만 (hasOwn — 'constructor' 같은 상속 속성 차단)
const orgKind = req => (Object.hasOwn(Org.KINDS, req.params.kind) ? req.params.kind : null);
const isDuplicate = error => error && error.code === 'ER_DUP_ENTRY';

exports.orgList = handle(async (req, res) => {
    const [departments, positions] = await Promise.all([Org.list(req.userCpId, 'departments'), Org.list(req.userCpId, 'positions')]);
    res.json({ departments, positions });
});

exports.orgCreate = handle(async (req, res) => {
    const kind = orgKind(req);
    if (!kind) return fail(res, 404, 'Not found');
    const name = orgName(req.body.name);
    if (!name) return fail(res, 400, 'Invalid name');
    try {
        res.json({ ok: true, id: await Org.create(req.userCpId, kind, name) });
    } catch (error) {
        if (isDuplicate(error)) return fail(res, 409, 'Duplicate name');
        throw error;
    }
});

exports.orgRename = handle(async (req, res) => {
    const kind = orgKind(req);
    const id = parseMbNo(req.params.id);
    if (!kind || !id) return fail(res, 404, 'Not found');
    const name = orgName(req.body.name);
    if (!name) return fail(res, 400, 'Invalid name');
    try {
        if (!(await Org.rename(req.userCpId, kind, id, name))) return fail(res, 404, 'Not found');
    } catch (error) {
        if (isDuplicate(error)) return fail(res, 409, 'Duplicate name');
        throw error;
    }
    res.json({ ok: true });
});

exports.orgMove = handle(async (req, res) => {
    const kind = orgKind(req);
    const id = parseMbNo(req.params.id);
    if (!kind || !id) return fail(res, 404, 'Not found');
    const { direction } = req.body;
    if (direction !== 'up' && direction !== 'down') return fail(res, 400, 'Invalid direction');
    if (!(await Org.move(req.userCpId, kind, id, direction))) return fail(res, 404, 'Not found');
    res.json({ ok: true });
});

exports.orgDelete = handle(async (req, res) => {
    const kind = orgKind(req);
    const id = parseMbNo(req.params.id);
    if (!kind || !id) return fail(res, 404, 'Not found');
    const result = await Org.remove(req.userCpId, kind, id);
    if (result === 'in use') return fail(res, 409, 'In use');
    if (result === 'not found') return fail(res, 404, 'Not found');
    res.json({ ok: true });
});

// ── 근태 현황·대신 취소 (관리자 3단계) ──
const MAX_RANGE_DAYS = 366; // 기간 최대 일수 (올해 전체 조회까지)
const DAY_MS = 24 * 60 * 60 * 1000;
const validRange = (from, to) =>
    isDateIn(from, '1900-01-01', '2999-12-31') &&
    isDateIn(to, '1900-01-01', '2999-12-31') &&
    from <= to &&
    (Date.parse(to) - Date.parse(from)) / DAY_MS < MAX_RANGE_DAYS;

exports.listLeaves = handle(async (req, res) => {
    const { from, to } = req.query;
    if (!validRange(from, to)) return fail(res, 400, 'Invalid range');
    res.json({ leaves: await Admin.listLeaves(req.userCpId, from, to) });
});

// 오늘 이후 근태만, 사유 필수 — 삭제·잔여 복원·장부·캘린더는 본인 취소와 같은 처리(Apply.cancelByAdmin)
exports.cancelLeave = handle(async (req, res) => {
    const id = parseMbNo(req.params.id);
    if (!id) return fail(res, 404, 'Leave not found');
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    if (!reason || reason.length > 200) return fail(res, 400, 'Invalid reason');

    const actor = await Admin.findByUserId(req.userCpId, req.userId);
    const leave = await Apply.cancelByAdmin({ id, cpId: req.userCpId, actorMbNo: actor.mb_no, reason });

    // 기록은 취소 후 — Slack 실패가 이미 처리된 취소를 실패처럼 보이게 하지 않도록
    try {
        const label = Apply.LEAVE_TYPES[leave.type]?.label ?? leave.type;
        await slack.sendSlackMessage(
            '#hibye-관리',
            `${escapeSlack(actor.user_name)}님이 ${escapeSlack(leave.userName)}님의 ${leave.md} ${label}을(를) 취소했어요 — 사유: ${escapeSlack(reason)}`,
        );
    } catch (error) {
        console.error('leave cancel slack notice failed:', error.message);
    }
    res.json({ ok: true });
});

// 관리자 대신 신청(시안 12) — 같은 회사 직원, 규칙은 본인 신청과 같은 Apply.insertMany(지난 날짜·공휴일·잔여 검사 그대로)
// 장부 변경자 = 관리자, 직원에게 웹 알림, #hibye-관리 기록
exports.applyLeave = handle(async (req, res) => {
    const mbNo = parseMbNo(req.body.mbNo);
    if (!mbNo) return fail(res, 404, 'User not found');
    const target = await Admin.findByMbNo(req.userCpId, mbNo);
    if (!target) return fail(res, 404, 'User not found');
    const actor = await Admin.findByUserId(req.userCpId, req.userId);
    const { dates, type, reason } = req.body;
    await Apply.insertMany({ userId: target.user_id, dates, type, reason, actorMbNo: actor.mb_no, cpId: req.userCpId });
    res.json({ ok: true });

    // 기록·알림은 신청 후 — 실패해도 신청은 그대로
    const label = Apply.LEAVE_TYPES[type]?.label ?? type;
    const days = [...dates].sort().map(d => d.slice(5).replace('-', '/')).join(', ');
    await notify({ cpId: req.userCpId, audience: 'user', targetMbNo: target.mb_no, category: 'leave', title: `${label} 대신 신청 · ${actor.user_name}`, body: days, href: '/vaca' });
    try {
        await slack.sendSlackMessage('#hibye-관리', `${escapeSlack(actor.user_name)}님이 ${escapeSlack(target.user_name)}님의 ${label}을(를) 대신 신청했어요 — ${days}`);
    } catch (error) {
        console.error('leave apply slack notice failed:', error.message);
    }
});
