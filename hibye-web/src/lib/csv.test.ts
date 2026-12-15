import { describe, expect, it } from 'vitest';
import { fetchAll, toCsv } from './csv';

describe('toCsv', () => {
    it('BOM + 쉼표·따옴표·줄바꿈 감싸기, 빈 값', () => {
        expect(toCsv(['이름', '메모'], [['a,b', 'say "hi"'], ['x\ny', null]])).toBe('﻿이름,메모\r\n"a,b","say ""hi"""\r\n"x\ny",');
    });
    it('수식으로 읽히는 글자는 앞에 따옴표(숫자는 그대로)', () => {
        expect(toCsv(['a'], [['=SUM(A1)'], [-100], ['-5']])).toBe("﻿a\r\n'=SUM(A1)\r\n-100\r\n'-5");
    });
});

describe('fetchAll', () => {
    it('total만큼 페이지를 이어 받음', async () => {
        const pages = [[1, 2], [3, 4], [5]];
        const got = await fetchAll(async p => ({ items: pages[p - 1] ?? [], total: 5 }));
        expect(got).toEqual([1, 2, 3, 4, 5]);
    });
});
