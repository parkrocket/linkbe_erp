// 사이트 설정(회사 정보·검색 노출) — 관리 API /api/admin/site-settings 모양 (서버 utils/siteSettingValidation.js와 같은 키)
export const COMPANY_FIELDS = [
    ['name', '회사명'],
    ['ceo', '대표'],
    ['bizNo', '사업자등록번호'],
    ['mailOrderNo', '통신판매업신고'],
    ['address', '주소'],
    ['tel', '대표 전화'],
    ['fax', '팩스'],
    ['email', '이메일'],
    ['hours', '운영 시간'],
    ['privacyOfficer', '개인정보 보호책임자'],
] as const;
export type CompanyKey = (typeof COMPANY_FIELDS)[number][0];
export type Company = Record<CompanyKey, string>;

// 지금 linkbe.kr 푸터·오시는 길에 적힌 값(공개 정보) — 저장된 값이 없을 때 화면에 미리 채움
export const DEFAULT_COMPANY: Company = {
    name: '링크비',
    ceo: '조인호',
    bizNo: '347-47-00369',
    mailOrderNo: '제2018-서울금천-0045호',
    address: '서울특별시 영등포구 양평로22길 21, 710호 (선유도 코오롱디지털타워)',
    tel: '02-6925-1774',
    fax: '070-4009-4410',
    email: 'lkb@linkbe.kr',
    hours: '평일 10:00 - 17:00',
    privacyOfficer: '',
};

export const SEO_PAGES = [
    { key: 'main', label: '메인', path: '/' },
    { key: 'about', label: '회사 소개', path: '/about' },
    { key: 'portfolio', label: '포트폴리오', path: '/portfolio' },
    { key: 'notice', label: '공지사항', path: '/notice' },
    { key: 'faq', label: 'FAQ', path: '/faq' },
    { key: 'contact', label: '1:1 문의', path: '/contact' },
    { key: 'location', label: '오시는 길', path: '/location' },
    { key: 'recruit', label: '채용', path: '/recruit' },
    { key: 'pay', label: '개인결제', path: '/pay' },
    { key: 'talent', label: '인재상', path: '/talent' },
] as const;
export type SeoPageKey = (typeof SEO_PAGES)[number]['key'];
export type SeoEntry = { title: string; description: string; imageFileId: number | null };
export type Settings = { company: Partial<Company>; seo: Partial<Record<SeoPageKey, SeoEntry>> };

export const TITLE_MAX = 60;
export const DESCRIPTION_MAX = 150;

export const withDefaults = (saved: Partial<Company>): Company =>
    Object.fromEntries(COMPANY_FIELDS.map(([k]) => [k, saved[k] ?? DEFAULT_COMPANY[k]])) as Company;

// 서버로 보낼 값 — 다 빈 페이지는 빼서 '지금 문구 그대로'
export const toPayload = (company: Company, seo: Partial<Record<SeoPageKey, SeoEntry>>) => ({
    company,
    seo: Object.fromEntries(
        Object.entries(seo)
            .map(([k, v]) => [k, { title: (v?.title ?? '').trim(), description: (v?.description ?? '').trim(), imageFileId: v?.imageFileId ?? null }] as const)
            .filter(([, v]) => v.title || v.description || v.imageFileId),
    ),
});

export const settingsErrorText = (error: string | undefined) =>
    ({
        'Invalid company': '회사 정보는 칸마다 200자까지 적을 수 있어요.',
        'Invalid seo title': `검색 결과 제목은 ${TITLE_MAX}자까지예요.`,
        'Invalid seo description': `검색 결과 설명은 ${DESCRIPTION_MAX}자까지예요.`,
        'Invalid seo image': '공유 이미지를 다시 올려 주세요.',
    })[error ?? ''] ?? '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
