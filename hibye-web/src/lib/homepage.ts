// 회사 홈페이지(linkbe.kr) 관리 — 권한·폼 검사·라벨 (서버 adminHomepageController와 같은 규칙)
import { kstDate, kstTime } from './schedule';

export type Board = 'notice' | 'portfolio';
export const BOARD_LABEL: Record<Board, string> = { notice: '공지사항', portfolio: '포트폴리오' };

// quick: linkbe.kr 새 디자인 '빠른 상담'(12-16), check: 무료 점검 결과 화면에서 낸 상담(점검 결과가 함께 옴 — 시안 15-3)
export const INQUIRY_KIND_LABEL = { qna: '1:1 문의', estimate: '견적 요청', quick: '프로젝트 상담', report: '개선안 리포트', check: '무료 점검' } as const;
export const INQUIRY_STATUS_LABEL = { new: '신규', in_progress: '처리 중', done: '완료' } as const;
export const INQUIRY_CATEGORY_LABEL: Record<string, string> = { homepage: '홈페이지', design: '디자인', blog: '블로그 디자인' };
export const CONTACT_METHOD_LABEL: Record<string, string> = { email: '이메일 회신', phone: '전화 연락' };
export type InquiryStatus = keyof typeof INQUIRY_STATUS_LABEL;

// 관리 API 응답 행 (DB 칸 그대로)
export type PostRow = {
    id: number;
    title: string;
    body_html?: string;
    thumbnail_file_id: number | null;
    client: string | null;
    category: string | null;
    site_url: string | null;
    show_on_main: number;
    sort_order: number;
    is_visible: number;
    created_at: string;
};
export type FaqRow = { id: number; question: string; answer_html: string; category: string | null; show_on_main: number; sort_order: number; is_visible: number };
export const MAX_MAIN_FAQS = 5; // 메인 페이지 노출 최대(서버와 같음)
export type PopupRow = {
    id: number;
    title: string;
    image_file_id: number | null;
    link_url: string | null;
    starts_at: string;
    ends_at: string;
    pos_left: number;
    pos_top: number;
    width: number;
    is_visible: number;
};
export type PageRow = { slug: string; title: string; body_html?: string; updated_at: string; effective_date?: string | null; version?: number };
// 안내 페이지 이전 버전(저장할 때마다 보관 — 시안 19)
export type PageVersion = { id: number; version: number; title: string; effective_date: string | null; saved_at: string | null; saved_by_name: string | null };
export type InquiryRow = {
    id: number;
    kind: keyof typeof INQUIRY_KIND_LABEL;
    name: string;
    company: string;
    category: string | null;
    status: InquiryStatus;
    created_at: string;
    phone?: string;
    email?: string;
    contact_method?: string | null;
    body?: string;
    admin_memo?: string | null;
    assignee?: number | null; // 담당자 직원 번호(시안 15)
    assignee_name?: string | null;
    check_urgent?: number | null; // 목록: 무료 점검 '시급'(미흡) 항목 수
    check?: InquiryCheck | null; // 상세: 무료 점검 결과 요약
};
// 무료 점검 결과 요약(서버 sanitizeCheck와 같은 모양) — 고객 브라우저가 보낸 값이라 글자로만 표시
export type InquiryCheckStatus = 'good' | 'warn' | 'bad';
export type InquiryCheck = {
    url: string;
    host: string;
    total: number;
    grade: 'A' | 'B' | 'C' | 'D' | 'F';
    scores: { seo: number | null; aeo: number | null; geo: number | null; entity: number | null; speed: number | null };
    counts: Record<InquiryCheckStatus, number>;
    blocking: number;
    via: string | null;
    checkedAt: string | null;
    top: string[];
    bots: { name: string; company: string; allowed: boolean; scored: boolean }[];
    items: { label: string; status: InquiryCheckStatus }[];
};
export type InquiryFile = { id: number; name: string; mime: string; size: number };

export const fileUrl = (id: number | null) => (id ? `/node/api/public/homepage/files/${id}` : null);

// 서버 시각(ISO) → <input type="datetime-local"> 값(한국 시간)
export const kstInput = (iso: string) => (iso ? `${kstDate(iso)}T${kstTime(iso)}` : '');

export type PostForm = {
    title: string;
    bodyHtml: string;
    isVisible: boolean;
    client: string;
    category: string;
    siteUrl: string;
    showOnMain: boolean;
    sortOrder: string;
    thumbnailFileId: number | null;
};
export type FormErrors<T> = Partial<Record<keyof T, string>>;

export function validatePostForm(form: PostForm): FormErrors<PostForm> {
    const errors: FormErrors<PostForm> = {};
    if (!form.title.trim()) errors.title = '제목을 입력해 주세요.';
    else if (form.title.trim().length > 200) errors.title = '제목은 200자까지예요.';
    if (form.siteUrl.trim() && !/^https?:\/\/\S+$/.test(form.siteUrl.trim())) errors.siteUrl = 'https:// 로 시작하는 주소를 입력해 주세요.';
    if (form.sortOrder.trim() && !/^-?\d+$/.test(form.sortOrder.trim())) errors.sortOrder = '정수로 입력해 주세요.';
    return errors;
}

export type PopupForm = {
    title: string;
    imageFileId: number | null;
    linkUrl: string;
    startsAt: string;
    endsAt: string;
    posLeft: string;
    posTop: string;
    width: string;
    isVisible: boolean;
};

const intBetween = (v: string, min: number, max: number) => /^\d+$/.test(v.trim()) && Number(v) >= min && Number(v) <= max;

export function validatePopupForm(form: PopupForm): FormErrors<PopupForm> {
    const errors: FormErrors<PopupForm> = {};
    if (!form.title.trim()) errors.title = '제목을 입력해 주세요.';
    if (!form.imageFileId) errors.imageFileId = '이미지를 올려 주세요.';
    if (!form.startsAt) errors.startsAt = '시작 시각을 입력해 주세요.';
    if (!form.endsAt) errors.endsAt = '끝 시각을 입력해 주세요.';
    else if (form.startsAt && form.endsAt <= form.startsAt) errors.endsAt = '끝 시각이 시작보다 늦어야 해요.';
    if (form.linkUrl.trim() && !/^https?:\/\/\S+$/.test(form.linkUrl.trim())) errors.linkUrl = 'https:// 로 시작하는 주소를 입력해 주세요.';
    if (!intBetween(form.width, 100, 1200)) errors.width = '100~1200 사이로 입력해 주세요.';
    if (!intBetween(form.posLeft, 0, 2000)) errors.posLeft = '0~2000 사이로 입력해 주세요.';
    if (!intBetween(form.posTop, 0, 2000)) errors.posTop = '0~2000 사이로 입력해 주세요.';
    return errors;
}

// 목록 페이지 수 (최소 1)
export const pageCount = (total: number, size: number) => Math.max(1, Math.ceil(total / size));
