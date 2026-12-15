// 메뉴별 권한(보기/수정) — 묶음 합치기·개별 조정·검사를 한 곳에서 (서버 requireAuth·관리 API, 화면 lib/perms.ts와 같은 키)
// 설계: docs/superpowers/specs/2026-12-15-accounts-permissions-design.md

const MENUS = [
    { key: 'home', label: '홈', group: '내 업무' },
    { key: 'vaca', label: '근태', group: '내 업무' },
    { key: 'calendar', label: '일정', group: '내 업무' },
    { key: 'expense', label: '경비', group: '내 업무' },
    { key: 'contracts', label: '견적·계약서', group: '내 업무' },
    { key: 'ledger', label: '매출/매입', group: '내 업무' },
    { key: 'siteContracts', label: '계약 관리', group: '내 업무' },
    { key: 'clients', label: '거래처 접속정보', group: '내 업무' },
    { key: 'inquiries', label: '문의', group: '웹사이트' },
    { key: 'shop', label: '개인결제', group: '웹사이트' },
    { key: 'recruit', label: '채용', group: '웹사이트' },
    { key: 'board', label: '게시판', group: '웹사이트' },
    { key: 'popup', label: '팝업·안내 페이지', group: '웹사이트' },
    { key: 'pending', label: '가입 승인', group: '직원' },
    { key: 'members', label: '직원', group: '직원' },
    { key: 'leaves', label: '근태 현황', group: '직원' },
    { key: 'balances', label: '연차·휴가', group: '직원' },
    { key: 'org', label: '조직', group: '직원' },
    { key: 'site', label: '사이트 설정', group: '설정' },
    { key: 'workSettings', label: '업무 설정', group: '설정' },
    { key: 'accounts', label: '계정·권한', group: '설정' },
];
const KEYS = new Set(MENUS.map(m => m.key));
const FIXED = ['home', 'vaca', 'calendar']; // 모든 승인 직원 고정 — 저장 값에서 무시
const SUPER_ONLY = 'accounts'; // 최고 관리자만 — 묶음·개별로 줄 수 없음
const RANK = { view: 1, edit: 2 };
const rank = level => RANK[level] ?? 0;

const parse = v => {
    if (typeof v !== 'string') return v;
    try {
        return JSON.parse(v);
    } catch {
        return null;
    }
};
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// 실제 권한 = 묶음 합치기(키별 큰 값) → 개별 조정이 덮음('none'은 뺌) → 고정 메뉴 edit. 최고 관리자는 모두 edit
function effectivePerms({ isSuper, groups = [], override = null }) {
    if (isSuper) return Object.fromEntries(MENUS.map(m => [m.key, 'edit']));
    const out = {};
    for (const g of groups.map(parse)) {
        if (!isObj(g)) continue;
        for (const [k, v] of Object.entries(g)) if (KEYS.has(k) && k !== SUPER_ONLY && rank(v) > rank(out[k])) out[k] = v;
    }
    const ov = parse(override);
    if (isObj(ov))
        for (const [k, v] of Object.entries(ov)) {
            if (!KEYS.has(k) || k === SUPER_ONLY) continue;
            if (v === 'none') delete out[k];
            else if (rank(v)) out[k] = v;
        }
    for (const k of FIXED) out[k] = 'edit';
    return out;
}

// 저장 전 검사 — 모르는 키·값, accounts가 있으면 null(거절). 고정 메뉴는 조용히 버림
function clean(obj, allowed) {
    if (!isObj(obj)) return null;
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
        if (!KEYS.has(k) || k === SUPER_ONLY || !allowed.includes(v)) return null;
        if (!FIXED.includes(k)) out[k] = v;
    }
    return out;
}
const cleanGroupPerms = obj => clean(obj, ['view', 'edit']);
const cleanOverride = obj => clean(obj, ['none', 'view', 'edit']);

const can = (perms, key, level = 'view') => rank(perms?.[key]) >= rank(level);

module.exports = { MENUS, KEYS, FIXED, SUPER_ONLY, rank, effectivePerms, cleanGroupPerms, cleanOverride, can };
