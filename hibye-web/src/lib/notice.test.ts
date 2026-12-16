import { describe, expect, it } from 'vitest';
import { categoryLabel, noticeStatus, toNoticeForm, toNoticePayload, validateNotice } from './notice';

describe('공지', () => {
    const now = Date.parse('2026-12-16T00:00:00Z');
    it('상태 — 비공개·예약·공개', () => {
        expect(noticeStatus({ is_visible: 0, publish_at: null }, now)).toBe('hidden');
        expect(noticeStatus({ is_visible: 1, publish_at: '2026-12-20T00:00:00Z' }, now)).toBe('scheduled');
        expect(noticeStatus({ is_visible: 1, publish_at: '2026-12-01T00:00:00Z' }, now)).toBe('visible');
        expect(noticeStatus({ is_visible: 1, publish_at: null }, now)).toBe('visible');
    });
    it('분류 — 빈 값은 공지', () => {
        expect(categoryLabel(null)).toBe('공지');
        expect(categoryLabel('event')).toBe('이벤트');
    });
    it('저장 값 — 예약을 끄면 게시 시각 비움, 첨부는 id만', () => {
        const f = { ...toNoticeForm(), title: ' 오픈 ', scheduled: false, publishAt: '2026-12-20T09:00', files: [{ id: 3, name: 'a.pdf', size: 1 }] };
        expect(toNoticePayload(f, true)).toMatchObject({ title: '오픈', isVisible: true, publishAt: '', fileIds: [3], showNew: true });
        expect(toNoticePayload({ ...f, scheduled: true }, false)).toMatchObject({ isVisible: false, publishAt: '2026-12-20T09:00' });
    });
    it('검사', () => {
        expect(validateNotice(toNoticeForm())).toBe('제목을 입력해 주세요.');
        expect(validateNotice({ ...toNoticeForm(), title: 'x', scheduled: true })).toBe('예약 일시를 입력해 주세요.');
        expect(validateNotice({ ...toNoticeForm(), title: 'x' })).toBeNull();
    });
});
