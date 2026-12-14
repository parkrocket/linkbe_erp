import { describe, expect, it } from 'vitest';
import { canSearch, flatItems, type SearchGroup } from './search';

describe('canSearch', () => {
    it('앞뒤 공백을 빼고 2~50자', () => {
        expect(canSearch(' a ')).toBe(false);
        expect(canSearch('ab')).toBe(true);
        expect(canSearch(' 법무 ')).toBe(true);
        expect(canSearch('a'.repeat(50))).toBe(true);
        expect(canSearch('a'.repeat(51))).toBe(false);
    });
});

describe('flatItems', () => {
    it('묶음 순서대로 펼치고 묶음 키를 붙임(키보드 이동 순서)', () => {
        const groups: SearchGroup[] = [
            { key: 'inquiries', label: '문의', total: 2, items: [{ id: 1, title: 'a', sub: '', href: '/a' }, { id: 2, title: 'b', sub: '', href: '/b' }] },
            { key: 'staff', label: '직원', total: 1, items: [{ id: 1, title: 'c', sub: '', href: '/c' }] },
        ];
        expect(flatItems(groups).map(x => `${x.group}:${x.id}`)).toEqual(['inquiries:1', 'inquiries:2', 'staff:1']);
    });
    it('빈 묶음은 건너뜀', () => {
        expect(flatItems([{ key: 'orders', label: '결제', total: 0, items: [] }])).toEqual([]);
    });
});
