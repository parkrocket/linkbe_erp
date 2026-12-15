import { describe, expect, it } from 'vitest';
import { fillDigits, mmss } from './twoFactor';

const empty = ['', '', '', '', '', ''];

describe('fillDigits — 6칸 번호 입력', () => {
    it('한 글자는 그 칸에, 숫자가 아니면 무시', () => {
        expect(fillDigits(empty, 2, '7')).toEqual(['', '', '7', '', '', '']);
        expect(fillDigits(empty, 0, 'a')).toEqual(empty);
    });
    it('붙여넣기는 그 칸부터 채우고 넘치면 버림, 숫자만', () => {
        expect(fillDigits(empty, 0, '482913')).toEqual(['4', '8', '2', '9', '1', '3']);
        expect(fillDigits(empty, 0, '482-913')).toEqual(['4', '8', '2', '9', '1', '3']);
        expect(fillDigits(empty, 4, '1234')).toEqual(['', '', '', '', '1', '2']);
    });
    it('이미 찬 칸에 치면 그 칸부터 차례로, 비우면 그 칸만 지움', () => {
        expect(fillDigits(['4', '', '', '', '', ''], 0, '45')).toEqual(['4', '5', '', '', '', '']);
        expect(fillDigits(['4', '', '', '', '', ''], 0, '')).toEqual(empty);
    });
});

describe('mmss', () => {
    it('남은 초 → 02:47, 음수는 00:00', () => {
        expect(mmss(167)).toBe('02:47');
        expect(mmss(5)).toBe('00:05');
        expect(mmss(-3)).toBe('00:00');
    });
});
