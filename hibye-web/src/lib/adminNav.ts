import { canManageHomepage } from './homepage';
import type { User } from './types';
import { canClientSecret, canWorkDoc } from './workDoc';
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
export type NavBadge = 'pending' | 'inquiries' | 'orders' | 'expense' | 'recruit';
export type NavTab = { href: string; label: string };
// tabs: 한 메뉴 안의 여러 화면(화면 위 탭으로 이동) — 메뉴는 그 화면들 어디서든 선택 표시
export type NavItem = { href: string; label: string; badge?: NavBadge; tabs?: NavTab[] };
export type NavGroup = { title: string; items: NavItem[] };
export type NavPerms = { admin: boolean; homepage: boolean; workDoc: boolean; clientSecret: boolean };

// 로그인 사용자 → 메뉴 권한(관리자는 모든 권한을 가진 것으로 봄 — 서버 requireAuth와 같은 기준)
export function permsOf(u: Pick<User, 'user_role' | 'homepage_access' | 'work_doc_access' | 'client_secret_access'>): NavPerms {
    const role = { user_role: u.user_role ?? 'member' };
    return {
        admin: u.user_role === 'admin',
        homepage: canManageHomepage({ ...role, homepage_access: u.homepage_access }),
        workDoc: canWorkDoc({ ...role, work_doc_access: u.work_doc_access }),
        clientSecret: canClientSecret({ ...role, client_secret_access: u.client_secret_access }),
    };
}

const hp = (key: HomepageMenu): NavTab => ({ href: `/admin/homepage/${key}`, label: HOMEPAGE_MENUS.find(m => m.key === key)!.label });

export function navFor(p: NavPerms): NavGroup[] {
    const groups: NavGroup[] = [
        {
            title: '내 업무',
            items: [
                { href: '/', label: '홈' },
                { href: '/vaca', label: '근태' },
                { href: '/calendar', label: '일정' },
                { href: '/work/expense', label: '경비', badge: 'expense' },
                ...(p.workDoc
                    ? [
                          { href: '/work/contracts', label: '견적·계약서' },
                          { href: '/work/ledger', label: '매출/매입' },
                          { href: '/work/site-contracts', label: '계약 관리' },
                      ]
                    : []),
                ...(p.clientSecret ? [{ href: '/work/clients', label: '거래처 접속정보' }] : []),
            ],
        },
    ];
    if (p.homepage)
        groups.push({
            title: '웹사이트',
            items: [
                { href: hp('inquiries').href, label: '문의', badge: 'inquiries' },
                { href: hp('orders').href, label: '개인결제', badge: 'orders', tabs: [hp('orders'), hp('products'), hp('customers')] },
                // 채용 — 공고 목록·등록(/admin/recruit, /new, /<id>)과 지원자 관리
                { href: '/admin/recruit', label: '채용', badge: 'recruit', tabs: [{ href: '/admin/recruit', label: '채용공고' }, { href: '/admin/recruit/applicants', label: '지원자 관리' }] },
                { href: hp('notice').href, label: '게시판', tabs: [hp('notice'), hp('portfolio'), hp('faq')] },
                { href: hp('popup').href, label: '팝업·안내 페이지', tabs: [hp('popup'), hp('pages')] },
            ],
        });
    if (p.admin)
        groups.push(
            {
                title: '직원',
                items: [
                    { href: '/admin/pending', label: '가입 승인', badge: 'pending' },
                    { href: '/admin/members', label: '직원' },
                    { href: '/admin/leaves', label: '근태 현황' },
                    { href: '/admin/balances', label: '연차·휴가' },
                    { href: '/admin/org', label: '조직' },
                ],
            },
            {
                title: '설정',
                items: [
                    { href: '/admin/site', label: '사이트 설정', tabs: [{ href: '/admin/site', label: '회사 정보·검색 노출' }, { href: '/admin/site/integrations', label: '연동' }, { href: '/admin/blocked-ips', label: '보안' }] },
                    {
                        href: '/admin/work/categories',
                        label: '업무 설정',
                        tabs: [...WORK_SETTINGS.map(m => ({ href: `/admin/work/${m.key}`, label: m.label })), { href: '/admin/security', label: '암호화 키' }],
                    },
                ],
            },
        );
    return groups;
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
