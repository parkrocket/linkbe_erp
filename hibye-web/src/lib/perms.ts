// 메뉴별 권한(보기/수정) — 서버 utils/permissions.js와 같은 키. 로그인 응답(/users/auth)의 user.perms만 보고 판단
// 설계: docs/superpowers/specs/2026-12-15-accounts-permissions-design.md

export const MENUS = [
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
] as const;

export type MenuKey = (typeof MENUS)[number]['key'];
export type Level = 'view' | 'edit';
export type Perms = Partial<Record<MenuKey, Level>>;

export const FIXED: readonly MenuKey[] = ['home', 'vaca', 'calendar']; // 모든 승인 직원 고정
export const MENU_LABEL = Object.fromEntries(MENUS.map(m => [m.key, m.label])) as Record<MenuKey, string>;

const RANK = { view: 1, edit: 2 } as const;
export const rank = (l: Level | 'none' | undefined) => (l === 'view' || l === 'edit' ? RANK[l] : 0);
export const can = (perms: Perms | undefined, key: MenuKey, level: Level = 'view') => rank(perms?.[key]) >= RANK[level];

// 주소 → 메뉴(권한 없음 화면·페이지 확인용). 누구나 쓰는 화면(홈·근태·일정·경비·마이페이지 등)은 null
const HOMEPAGE: Record<string, MenuKey> = { inquiries: 'inquiries', orders: 'shop', products: 'shop', customers: 'shop', notice: 'board', portfolio: 'board', faq: 'board', popup: 'popup', pages: 'popup' };
const PREFIX: [string, MenuKey][] = [
    ['/work/contracts', 'contracts'],
    ['/work/viral', 'contracts'],
    ['/work/ledger', 'ledger'],
    ['/work/site-contracts', 'siteContracts'],
    ['/work/clients', 'clients'],
    ['/admin/recruit', 'recruit'],
    ['/admin/pending', 'pending'],
    ['/admin/members', 'members'],
    ['/admin/leaves', 'leaves'],
    ['/admin/balances', 'balances'],
    ['/admin/org', 'org'],
    ['/admin/site', 'site'],
    ['/admin/blocked-ips', 'site'],
    ['/admin/work', 'workSettings'],
    ['/admin/accounts', 'accounts'],
    ['/admin/security', 'accounts'],
];
export function menuForPath(path: string): MenuKey | null {
    const hp = /^\/admin\/homepage\/([^/?#]+)/.exec(path);
    if (hp) return HOMEPAGE[hp[1]] ?? null;
    return PREFIX.find(([p]) => path === p || path.startsWith(`${p}/`))?.[1] ?? null;
}
