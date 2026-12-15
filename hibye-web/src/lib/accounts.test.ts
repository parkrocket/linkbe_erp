import { describe, expect, it } from 'vitest';
import { applyLevel, chipSummary, groupPerms, resultSummary, rowState, type PermGroup } from './accounts';
import type { Perms } from './perms';

const base: PermGroup = { id: 1, name: '직원 (기본)', kind: 'base', perms: {}, members: [], count: 0, updatedAt: '1' };
const sales: PermGroup = { id: 2, name: '영업 · 상담', kind: 'custom', perms: { inquiries: 'edit', contracts: 'edit' }, members: [], count: 0, updatedAt: '1' };
const hr: PermGroup = { id: 3, name: '인사', kind: 'custom', perms: { inquiries: 'view', members: 'edit' }, members: [], count: 0, updatedAt: '1' };

describe('groupPerms — 직원(기본) + 고른 묶음 합치기', () => {
    it('키별 큰 값, 고정 메뉴는 늘 수정, 안 고른 묶음은 빠짐', () => {
        expect(groupPerms([base, sales, hr], [3])).toEqual({ home: 'edit', vaca: 'edit', calendar: 'edit', inquiries: 'view', members: 'edit' });
        expect(groupPerms([base, sales, hr], [2, 3]).inquiries).toBe('edit');
    });
});

describe('rowState — 묶음 기본값과 개별 조정', () => {
    it('묶음보다 높이면 add, 빼면 remove, 같으면 표시 없음', () => {
        const b: Perms = { inquiries: 'view', clients: 'edit' };
        expect(rowState(b, { inquiries: 'edit' }, 'inquiries')).toEqual({ level: 'edit', mark: 'add' });
        expect(rowState(b, { clients: 'none' }, 'clients')).toEqual({ level: undefined, mark: 'remove' });
        expect(rowState(b, { clients: 'view' }, 'clients')).toEqual({ level: 'view', mark: 'remove' });
        expect(rowState(b, {}, 'inquiries')).toEqual({ level: 'view', mark: null });
        expect(rowState(b, { ledger: 'view' }, 'ledger')).toEqual({ level: 'view', mark: 'add' });
    });
});

describe('applyLevel — 스위치·보기/수정을 누르면 개별 조정을 고침', () => {
    it('묶음 값과 같아지면 개별 조정에서 지움', () => {
        const b: Perms = { inquiries: 'view' };
        expect(applyLevel(b, {}, 'inquiries', 'edit')).toEqual({ inquiries: 'edit' });
        expect(applyLevel(b, { inquiries: 'edit' }, 'inquiries', 'view')).toEqual({});
        expect(applyLevel(b, {}, 'inquiries', undefined)).toEqual({ inquiries: 'none' });
        expect(applyLevel(b, { ledger: 'view' }, 'ledger', undefined)).toEqual({});
    });
});

describe('resultSummary·chipSummary — 시안 31 결과 줄과 목록 칩', () => {
    it('묶음 기본 14개 + 추가 2개 − 1개 = 메뉴 15개', () => {
        const b: Perms = { home: 'edit', vaca: 'edit', calendar: 'edit', expense: 'edit', inquiries: 'edit', recruit: 'edit', board: 'edit', popup: 'edit', pending: 'edit', members: 'edit', leaves: 'edit', balances: 'edit', org: 'edit', clients: 'view' };
        const override = { siteContracts: 'view', shop: 'view', clients: 'none' } as const;
        expect(resultSummary(b, override)).toEqual({ base: 14, add: 2, remove: 1, total: 15 });
        expect(chipSummary(b, override)).toEqual({ extra: 2, removed: 1 });
    });
    it('보기 → 수정으로 올리면 추가, 수정 → 보기로 내리면 뺌(메뉴 수는 그대로)', () => {
        const b: Perms = { home: 'edit', vaca: 'edit', calendar: 'edit', inquiries: 'view', ledger: 'edit' };
        expect(resultSummary(b, { inquiries: 'edit', ledger: 'view' })).toEqual({ base: 5, add: 1, remove: 1, total: 5 });
    });
});
