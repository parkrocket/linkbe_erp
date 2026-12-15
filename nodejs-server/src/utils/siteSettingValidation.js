// 사이트 설정 검증 — 회사 정보 10칸, 페이지별 검색 제목(60)·설명(150)·공유 이미지(파일 id)
const COMPANY_KEYS = ['name', 'ceo', 'bizNo', 'mailOrderNo', 'address', 'tel', 'fax', 'email', 'hours', 'privacyOfficer'];
// 견적 요청(estimate)은 linkbe-web에 다른 작업이 있어 이번엔 제외
const SEO_PAGES = ['main', 'about', 'portfolio', 'notice', 'faq', 'contact', 'location', 'recruit', 'pay', 'talent'];

const text = v => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : null);

exports.COMPANY_KEYS = COMPANY_KEYS;
exports.SEO_PAGES = SEO_PAGES;

exports.validateSettings = (body = {}) => {
    const c = body.company;
    if (!c || typeof c !== 'object' || Object.keys(c).some(k => !COMPANY_KEYS.includes(k))) return { error: 'Invalid company' };
    const company = {};
    for (const k of COMPANY_KEYS) {
        const v = c[k] === undefined ? '' : text(c[k]);
        if (v === null || v.length > 200) return { error: 'Invalid company' };
        company[k] = v;
    }
    const s = body.seo;
    if (!s || typeof s !== 'object' || Array.isArray(s)) return { error: 'Invalid seo page' };
    const seo = {};
    for (const [page, raw] of Object.entries(s)) {
        if (!SEO_PAGES.includes(page) || !raw || typeof raw !== 'object') return { error: 'Invalid seo page' };
        const title = raw.title === undefined ? '' : text(raw.title);
        const description = raw.description === undefined ? '' : text(raw.description);
        if (title === null || title.length > 60) return { error: 'Invalid seo title' };
        if (description === null || description.length > 150) return { error: 'Invalid seo description' };
        const img = raw.imageFileId ?? null;
        if (img !== null && !(Number.isInteger(img) && img > 0)) return { error: 'Invalid seo image' };
        // 다 비어 있으면 저장하지 않음(= linkbe.kr 지금 문구 그대로)
        if (title || description || img) seo[page] = { title, description, imageFileId: img };
    }
    return { value: { company, seo } };
};
