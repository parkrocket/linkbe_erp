import { describe, expect, it } from 'vitest';
import { DEFAULT_COMPANY, SEO_PAGES, toPayload, withDefaults } from './siteSettings';

describe('withDefaults', () => {
    it('저장된 값이 없으면 지금 linkbe.kr 값으로 채움, 있으면 저장 값 우선', () => {
        expect(withDefaults({}).name).toBe(DEFAULT_COMPANY.name);
        expect(withDefaults({ name: '새이름' }).name).toBe('새이름');
        expect(withDefaults({ fax: '' }).fax).toBe('');
    });
});

describe('toPayload', () => {
    it('빈 페이지는 빼고 이미지 없음은 null', () => {
        const p = toPayload(DEFAULT_COMPANY, { main: { title: ' t ', description: '', imageFileId: null }, about: { title: '', description: '', imageFileId: null } });
        expect(Object.keys(p.seo)).toEqual(['main']);
        expect(p.seo.main).toEqual({ title: 't', description: '', imageFileId: null });
    });
    it('페이지 목록은 서버와 같은 10개(견적 요청 제외)', () => {
        expect(SEO_PAGES.map(p => p.key)).toEqual(['main', 'about', 'portfolio', 'notice', 'faq', 'contact', 'location', 'recruit', 'pay', 'talent']);
    });
});
