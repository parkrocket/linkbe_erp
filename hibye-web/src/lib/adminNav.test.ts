import { describe, expect, it } from 'vitest';
import { activeNavItem, HOMEPAGE_MENUS, isHomepageMenu, isWorkSettingsTab, legacyAdminPath, navFor } from './adminNav';
import { MENUS, type Perms } from './perms';

const ALL: Perms = Object.fromEntries(MENUS.map(m => [m.key, 'edit']));
const NONE: Perms = { home: 'edit', vaca: 'edit', calendar: 'edit' };
const hrefs = (p: Perms) => navFor(p).flatMap(g => g.items.map(i => i.href));

describe('navFor — 메뉴 권한별 사이드바', () => {
    it('직원(기본): 내 업무의 홈·근태·일정·경비만', () => {
        expect(navFor(NONE).map(g => g.title)).toEqual(['내 업무']);
        expect(hrefs(NONE)).toEqual(['/', '/vaca', '/calendar', '/work/expense']);
        expect(hrefs({})).toEqual(['/', '/vaca', '/calendar', '/work/expense']);
    });
    it('업무 메뉴는 하나씩(보기 권한이면 보임)', () => {
        expect(hrefs({ ...NONE, contracts: 'view' })).toEqual(['/', '/vaca', '/calendar', '/work/expense', '/work/contracts']);
        expect(hrefs({ ...NONE, ledger: 'view', clients: 'edit' })).toEqual(['/', '/vaca', '/calendar', '/work/expense', '/work/ledger', '/work/clients']);
    });
    it('웹사이트·직원 묶음은 권한 있는 메뉴만', () => {
        const groups = navFor({ ...NONE, inquiries: 'view', members: 'edit' });
        expect(groups.map(g => g.title)).toEqual(['내 업무', '웹사이트', '직원']);
        expect(groups[1].items.map(i => i.label)).toEqual(['문의', '개선안 리포트']);
        expect(groups[2].items.map(i => i.href)).toEqual(['/admin/members']);
    });
    it('웹사이트 전체: 9개 화면을 4개 메뉴로 + 개선안 리포트·채용', () => {
        const groups = navFor(ALL);
        const tabs = groups[1].items.flatMap(i => i.tabs ?? [i]).map(t => t.href);
        expect([...tabs].sort()).toEqual([...HOMEPAGE_MENUS.map(m => `/admin/homepage/${m.key}`), '/admin/reports', '/admin/recruit', '/admin/recruit/applicants'].sort());
    });
    it('최고 관리자: 네 묶음, 설정에 계정·권한(탭 2개)·업무 설정에 암호화 키', () => {
        const groups = navFor(ALL);
        expect(groups.map(g => g.title)).toEqual(['내 업무', '웹사이트', '직원', '설정']);
        expect(groups[2].items.map(i => i.href)).toEqual(['/admin/pending', '/admin/members', '/admin/leaves', '/admin/balances', '/admin/org']);
        expect(groups[3].items.map(i => i.label)).toEqual(['사이트 설정', '업무 설정', '계정·권한']);
        expect(groups[3].items[1].tabs?.map(t => t.href)).toEqual(['/admin/work/categories', '/admin/work/items', '/admin/work/docs', '/admin/work/accounts', '/admin/security']);
        expect(groups[3].items[2].tabs?.map(t => t.href)).toEqual(['/admin/accounts', '/admin/accounts/groups', '/admin/accounts/log']);
    });
    it('업무 설정만 받은 사람: 암호화 키 탭·계정·권한 없음', () => {
        const groups = navFor({ ...NONE, workSettings: 'edit' });
        expect(groups[1].items.map(i => i.label)).toEqual(['업무 설정']);
        expect(groups[1].items[0].tabs?.map(t => t.href)).not.toContain('/admin/security');
    });
    it('지금 주소의 메뉴: 탭 화면·하위 주소 포함, 홈은 정확히', () => {
        const groups = navFor(ALL);
        expect(activeNavItem(groups, '/admin/homepage/customers')?.label).toBe('개인결제');
        expect(activeNavItem(groups, '/admin/security')?.label).toBe('업무 설정');
        expect(activeNavItem(groups, '/work/contracts/3/print')?.label).toBe('견적·계약서');
        expect(activeNavItem(groups, '/admin/members')?.label).toBe('직원');
        expect(activeNavItem(groups, '/admin/accounts/groups')?.label).toBe('계정·권한');
        expect(activeNavItem(groups, '/mypage')).toBeUndefined();
    });
});

describe('legacyAdminPath — 예전 /admin?tab= 주소', () => {
    it('탭 이름 → 새 주소, 모르면 대시보드, 없으면 null', () => {
        expect(legacyAdminPath(undefined)).toBeNull();
        expect(legacyAdminPath('homepage')).toBe('/admin/homepage/inquiries');
        expect(legacyAdminPath('members')).toBe('/admin/members');
        expect(legacyAdminPath('security')).toBe('/admin/security');
        expect(legacyAdminPath('x')).toBe('/admin');
        expect(legacyAdminPath('constructor')).toBe('/admin');
    });
});

describe('isWorkSettingsTab', () => {
    it('정해진 이름만', () => {
        expect(isWorkSettingsTab('docs')).toBe(true);
        expect(isWorkSettingsTab('Docs')).toBe(false);
        expect(isWorkSettingsTab('constructor')).toBe(false);
    });
});

describe('isHomepageMenu', () => {
    it('정해진 이름만', () => {
        expect(isHomepageMenu('faq')).toBe(true);
        expect(isHomepageMenu('FAQ')).toBe(false);
        expect(isHomepageMenu('constructor')).toBe(false);
        expect(isHomepageMenu('')).toBe(false);
    });
});
