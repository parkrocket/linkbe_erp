import { describe, expect, it } from 'vitest';
import { can, MENUS, menuForPath } from './perms';

describe('can — 메뉴별 보기/수정', () => {
    it('보기만이면 수정 불가, 수정이면 보기도 가능, 없으면 둘 다 불가', () => {
        expect(can({ ledger: 'view' }, 'ledger', 'edit')).toBe(false);
        expect(can({ ledger: 'view' }, 'ledger')).toBe(true);
        expect(can({ ledger: 'edit' }, 'ledger')).toBe(true);
        expect(can({}, 'ledger')).toBe(false);
        expect(can(undefined, 'ledger')).toBe(false);
    });
    it('메뉴 키는 서버(utils/permissions.js)와 같은 21개', () => {
        expect(MENUS.map(m => m.key)).toEqual([
            'home', 'vaca', 'calendar', 'expense', 'contracts', 'ledger', 'siteContracts', 'clients',
            'inquiries', 'shop', 'recruit', 'board', 'popup',
            'pending', 'members', 'leaves', 'balances', 'org',
            'site', 'workSettings', 'accounts',
        ]);
    });
});

describe('menuForPath — 주소가 속한 메뉴', () => {
    it.each([
        ['/admin/homepage/products', 'shop'],
        ['/admin/homepage/customers', 'shop'],
        ['/admin/homepage/inquiries', 'inquiries'],
        ['/admin/homepage/faq', 'board'],
        ['/admin/homepage/pages', 'popup'],
        ['/admin/recruit/applicants', 'recruit'],
        ['/work/contracts/3/print', 'contracts'],
        ['/work/viral', 'contracts'],
        ['/work/ledger', 'ledger'],
        ['/work/site-contracts', 'siteContracts'],
        ['/work/clients/5', 'clients'],
        ['/admin/members', 'members'],
        ['/admin/blocked-ips', 'site'],
        ['/admin/site/integrations', 'site'],
        ['/admin/work/docs', 'workSettings'],
        ['/admin/accounts/groups', 'accounts'],
        ['/admin/security', 'accounts'],
    ])('%s → %s', (path, key) => expect(menuForPath(path)).toBe(key));
    it('누구나 쓰는 화면은 null', () => {
        for (const p of ['/', '/vaca', '/calendar', '/work/expense', '/mypage', '/notifications']) expect(menuForPath(p)).toBeNull();
    });
});
