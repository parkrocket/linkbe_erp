import { describe, expect, it } from 'vitest';
import { dDay, emptyJobForm, periodLabel, stageMailText, toJobPayload } from './recruit';

describe('periodLabel·dDay', () => {
    it('상시는 상시 채용, 마감일은 ~ YYYY.MM.DD', () => {
        expect(periodLabel({ periodType: 'always', deadline: null })).toBe('상시 채용');
        expect(periodLabel({ periodType: 'deadline', deadline: '2026-12-15' })).toBe('~ 2026.12.15');
    });
    it('남은 날(오늘 마감은 0, 지나면 음수)', () => {
        expect(dDay('2026-12-15', '2026-11-25')).toBe(20);
        expect(dDay('2026-12-15', '2026-12-15')).toBe(0);
        expect(dDay('2026-12-15', '2026-12-16')).toBe(-1);
    });
});

describe('toJobPayload', () => {
    it('상시면 마감일을 보내지 않고, 칩 앞뒤 공백 제거', () => {
        const p = toJobPayload({ ...emptyJobForm(), title: 'a', periodType: 'always', deadline: '2026-12-31', stages: [' 서류 ', ''] }, true);
        expect(p.deadline).toBe('');
        expect(p.stages).toEqual(['서류']);
        expect(p.publish).toBe(true);
    });
});

describe('단계 안내 메일 문구', () => {
    it('이름·공고 제목이 들어가고 단계마다 다름', () => {
        const t = stageMailText('fail', '홍길동', '디자이너');
        expect(t).toContain('홍길동님');
        expect(t).toContain("'디자이너'");
        expect(t).toContain('함께하지 못하게');
        expect(stageMailText('pass', 'a', 'b')).toContain('합격');
    });
});
