import { describe, expect, it } from 'vitest';
import { activeNavItem, HOMEPAGE_MENUS, isHomepageMenu, isWorkSettingsTab, legacyAdminPath, navFor } from './adminNav';

const ALL = { admin: true, homepage: true, workDoc: true, clientSecret: true };
const NONE = { admin: false, homepage: false, workDoc: false, clientSecret: false };
const hrefs = (p: typeof ALL) => navFor(p).flatMap(g => g.items.map(i => i.href));

describe('navFor — 권한별 사이드바 메뉴', () => {
    it('직원(기본): 내 업무의 홈·근태·일정·경비만', () => {
        expect(navFor(NONE).map(g => g.title)).toEqual(['내 업무']);
        expect(hrefs(NONE)).toEqual(['/', '/vaca', '/calendar', '/work/expense']);
    });
    it('업무 문서·거래처 권한은 각각', () => {
        expect(hrefs({ ...NONE, workDoc: true })).toEqual(['/', '/vaca', '/calendar', '/work/expense', '/work/contracts', '/work/ledger', '/work/site-contracts']);
        expect(hrefs({ ...NONE, clientSecret: true })).toContain('/work/clients');
        expect(hrefs({ ...NONE, clientSecret: true })).not.toContain('/work/contracts');
    });
    it('홈페이지 권한자: 웹사이트 묶음(9개 화면을 4개 메뉴로), 직원·설정 없음', () => {
        const groups = navFor({ ...NONE, homepage: true });
        expect(groups.map(g => g.title)).toEqual(['내 업무', '웹사이트']);
        const tabs = groups[1].items.flatMap(i => i.tabs ?? [i]).map(t => t.href);
        expect([...tabs].sort()).toEqual(HOMEPAGE_MENUS.map(m => `/admin/homepage/${m.key}`).sort());
    });
    it('관리자: 내 업무·웹사이트·직원·설정, 업무 설정 탭에 암호화 키', () => {
        const groups = navFor(ALL);
        expect(groups.map(g => g.title)).toEqual(['내 업무', '웹사이트', '직원', '설정']);
        expect(groups[2].items.map(i => i.href)).toEqual(['/admin', '/admin/pending', '/admin/members', '/admin/leaves', '/admin/balances', '/admin/org']);
        expect(groups[3].items[1].tabs?.map(t => t.href)).toEqual(['/admin/work/categories', '/admin/work/items', '/admin/work/docs', '/admin/work/accounts', '/admin/security']);
    });
    it('지금 주소의 메뉴: 탭 화면·하위 주소 포함, 홈·관리 현황은 정확히', () => {
        const groups = navFor(ALL);
        expect(activeNavItem(groups, '/admin/homepage/customers')?.label).toBe('개인결제');
        expect(activeNavItem(groups, '/admin/security')?.label).toBe('업무 설정');
        expect(activeNavItem(groups, '/work/contracts/3/print')?.label).toBe('견적·계약서');
        expect(activeNavItem(groups, '/admin')?.label).toBe('관리 현황');
        expect(activeNavItem(groups, '/admin/members')?.label).toBe('직원');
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
