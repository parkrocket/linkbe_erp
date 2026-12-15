import { describe, expect, it } from 'vitest';
import { AUDIT_KINDS, atLabel, kindLabel } from './audit';

describe('변경 기록 표시', () => {
    it('종류 이름 — 서버 kind 8개', () => {
        expect(AUDIT_KINDS.map(k => k.key)).toEqual(['perm', 'group', 'secret', 'client', 'balance', 'leave', 'grant', 'security']);
        expect(kindLabel('secret')).toBe('비밀번호 열람');
        expect(kindLabel('unknown')).toBe('unknown');
    });
    it('일시는 한국 시간 MM/DD HH:mm', () => {
        expect(atLabel('2026-11-20T06:12:00.000Z')).toBe('11/20 15:12');
        expect(atLabel('2026-12-31T15:30:00.000Z')).toBe('01/01 00:30');
    });
});
