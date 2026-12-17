import { can, type Perms } from './perms';
// 관리 화면 메뉴 — 묶음·주소·이름·권한을 한 곳에서 (사이드 메뉴·모바일 선택 상자·예전 주소 이동이 함께 씀)

export const HOMEPAGE_MENUS = [
    { key: 'inquiries', label: '문의함' },
    { key: 'orders', label: '주문' },
    { key: 'products', label: '개인결제 상품' },
    { key: 'customers', label: '고객 회원' },
    { key: 'notice', label: '공지사항' },
    { key: 'portfolio', label: '포트폴리오' },
    { key: 'faq', label: 'FAQ' },
    { key: 'popup', label: '메인 팝업' },
    { key: 'pages', label: '안내 페이지' },
] as const;
export type HomepageMenu = (typeof HOMEPAGE_MENUS)[number]['key'];

// 업무 설정(견적·계약서 분류·품목 문구·양식, 매출/매입 계정과목) — 관리자만 (11-05: 업무 메뉴에서 옮김)
export const WORK_SETTINGS = [
    { key: 'categories', label: '분류' },
    { key: 'items', label: '품목 문구' },
    { key: 'docs', label: '양식' },
    { key: 'accounts', label: '계정과목' },
] as const;
export type WorkSettingsTab = (typeof WORK_SETTINGS)[number]['key'];
export const isWorkSettingsTab = (v: string): v is WorkSettingsTab => WORK_SETTINGS.some(m => m.key === v);

// 홈페이지 권한자의 첫 화면(문의함이 가장 자주 확인하는 곳)
export const HOMEPAGE_HOME = '/admin/homepage/inquiries';

// 프로토타입 키(constructor 등)가 걸리지 않게 목록에서 직접 찾음
export const isHomepageMenu = (v: string): v is HomepageMenu => HOMEPAGE_MENUS.some(m => m.key === v);

// ── 사이드바 메뉴(피그마 '관리자 권한별 메뉴' — 모든 구성원이 같은 화면, 권한에 따라 보이는 메뉴만 다름) ──
export type NavBadge = 'pending' | 'inquiries' | 'orders' | 'expense' | 'recruit' | 'reports';
export type NavTab = { href: string; label: string };
// tabs: 한 메뉴 안의 여러 화면(화면 위 탭으로 이동) — 메뉴는 그 화면들 어디서든 선택 표시
export type NavItem = { href: string; label: string; badge?: NavBadge; tabs?: NavTab[] };
export type NavGroup = { title: string; items: NavItem[] };
const hp = (key: HomepageMenu): NavTab => ({ href: `/admin/homepage/${key}`, label: HOMEPAGE_MENUS.find(m => m.key === key)!.label });

// 보기 권한이 있는 메뉴만, 빈 묶음은 뺌 (perms = 로그인 응답 user.perms — 서버 requireAuth와 같은 계산)
export function navFor(p: Perms): NavGroup[] {
    const pick = (items: [boolean, NavItem][]) => items.filter(([ok]) => ok).map(([, item]) => item);
    const groups: NavGroup[] = [
        {
            title: '내 업무',
            items: [
                { href: '/', label: '홈' },
                { href: '/vaca', label: '근태' },
                { href: '/calendar', label: '일정' },
                { href: '/work/expense', label: '경비', badge: 'expense' }, // 내 경비는 누구나, 전체 보기·승인은 경비 권한
                ...pick([
                    [can(p, 'contracts'), { href: '/work/contracts', label: '견적·계약서' }],
                    [can(p, 'ledger'), { href: '/work/ledger', label: '매출/매입' }],
                    [can(p, 'siteContracts'), { href: '/work/site-contracts', label: '계약 관리' }],
                    [can(p, 'clients'), { href: '/work/clients', label: '거래처 접속정보' }],
                ]),
            ],
        },
        {
            title: '웹사이트',
            items: pick([
                [can(p, 'inquiries'), { href: hp('inquiries').href, label: '문의', badge: 'inquiries' }],
                // 개선안 리포트(시안 15-4·15-5) — 문의 권한으로 봄. 배지 = 접수 건수
                [can(p, 'inquiries'), { href: '/admin/reports', label: '개선안 리포트', badge: 'reports' }],
                [can(p, 'shop'), { href: hp('orders').href, label: '개인결제', badge: 'orders', tabs: [hp('orders'), hp('products'), hp('customers')] }],
                // 채용 — 공고 목록·등록(/admin/recruit, /new, /<id>)과 지원자 관리
                [can(p, 'recruit'), { href: '/admin/recruit', label: '채용', badge: 'recruit', tabs: [{ href: '/admin/recruit', label: '채용공고' }, { href: '/admin/recruit/applicants', label: '지원자 관리' }] }],
                [can(p, 'board'), { href: hp('notice').href, label: '게시판', tabs: [hp('notice'), hp('portfolio'), hp('faq')] }],
                [can(p, 'popup'), { href: hp('popup').href, label: '팝업·안내 페이지', tabs: [hp('popup'), hp('pages')] }],
            ]),
        },
        {
            title: '직원',
            items: pick([
                [can(p, 'pending'), { href: '/admin/pending', label: '가입 승인', badge: 'pending' }],
                [can(p, 'members'), { href: '/admin/members', label: '직원' }],
                [can(p, 'leaves'), { href: '/admin/leaves', label: '근태 현황' }],
                [can(p, 'balances'), { href: '/admin/balances', label: '연차·휴가' }],
                [can(p, 'org'), { href: '/admin/org', label: '조직' }],
            ]),
        },
        {
            title: '설정',
            items: pick([
                [can(p, 'site'), { href: '/admin/site', label: '사이트 설정', tabs: [{ href: '/admin/site', label: '회사 정보·검색 노출' }, { href: '/admin/site/report', label: '무료 점검 · 리포트' }, { href: '/admin/site/integrations', label: '연동' }, { href: '/admin/blocked-ips', label: '보안' }] }],
                [
                    can(p, 'workSettings'),
                    {
                        href: '/admin/work/categories',
                        label: '업무 설정',
                        // 암호화 키는 최고 관리자만(계정·권한과 같은 기준)
                        tabs: [...WORK_SETTINGS.map(m => ({ href: `/admin/work/${m.key}`, label: m.label })), ...(can(p, 'accounts') ? [{ href: '/admin/security', label: '암호화 키' }] : [])],
                    },
                ],
                [can(p, 'accounts'), { href: '/admin/accounts', label: '계정·권한', tabs: [{ href: '/admin/accounts', label: '직원 계정' }, { href: '/admin/accounts/groups', label: '권한 묶음' }, { href: '/admin/accounts/log', label: '변경 기록' }] }],
            ]),
        },
    ];
    return groups.filter(g => g.items.length > 0);
}

// 메뉴가 지금 주소를 담당하는지 — 홈('/')은 정확히 그 주소, 나머지는 하위 주소·탭 화면까지
const covers = (path: string, href: string) => (href === '/' ? path === href : path === href || path.startsWith(`${href}/`));
export const isNavActive = (path: string, item: NavItem) => (item.tabs ?? [item]).some(t => covers(path, t.href));

// 지금 주소의 메뉴(탭이 있으면 화면 위 탭을 그림)
export const activeNavItem = (groups: NavGroup[], path: string) => groups.flatMap(g => g.items).find(i => isNavActive(path, i));

// 예전 주소 /admin?tab=<탭> → 새 주소 (Slack 알림·북마크). tab이 없으면 null
const LEGACY_TABS = ['pending', 'members', 'leaves', 'balances', 'org', 'security'];
export function legacyAdminPath(tab: string | undefined): string | null {
    if (tab === undefined) return null;
    if (tab === 'homepage') return HOMEPAGE_HOME;
    return LEGACY_TABS.includes(tab) ? `/admin/${tab}` : '/admin';
}
