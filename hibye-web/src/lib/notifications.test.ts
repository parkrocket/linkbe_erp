import { describe, expect, it } from 'vitest';
import { dayGroup, timeLabel } from './notifications';

// 기준: KST 2026-12-14(월) 15:00 = UTC 06:00
const NOW = Date.parse('2026-12-14T06:00:00Z');
const kst = (s: string) => new Date(`${s}+09:00`).toISOString();

describe('timeLabel', () => {
    it('1시간 안은 분, 오늘은 시간, 어제는 시각, 그 전은 날짜(KST)', () => {
        expect(timeLabel(kst('2026-12-14T14:59:30'), NOW)).toBe('방금');
        expect(timeLabel(kst('2026-12-14T14:50:00'), NOW)).toBe('10분 전');
        expect(timeLabel(kst('2026-12-14T14:01:00'), NOW)).toBe('59분 전');
        expect(timeLabel(kst('2026-12-14T14:00:00'), NOW)).toBe('1시간 전');
        expect(timeLabel(kst('2026-12-14T00:10:00'), NOW)).toBe('14시간 전');
        expect(timeLabel(kst('2026-12-13T23:59:00'), NOW)).toBe('어제 23:59');
        expect(timeLabel(kst('2026-12-12T16:20:00'), NOW)).toBe('12/12');
    });
});

describe('dayGroup', () => {
    it('오늘·어제·이번 주(월요일부터)·이전 — KST 자정 기준', () => {
        expect(dayGroup(kst('2026-12-14T00:00:00'), NOW)).toBe('오늘');
        expect(dayGroup(kst('2026-12-13T23:59:59'), NOW)).toBe('어제');
        // 12/14가 월요일이라 이번 주는 오늘뿐 → 12/12는 이전
        expect(dayGroup(kst('2026-12-12T10:00:00'), NOW)).toBe('이전');
        const thu = Date.parse('2026-12-17T06:00:00Z'); // 목요일 15:00 KST
        expect(dayGroup(kst('2026-12-15T09:00:00'), thu)).toBe('이번 주');
        expect(dayGroup(kst('2026-12-13T09:00:00'), thu)).toBe('이전');
    });
});
