// 공지사항(시안 46·46-1) — 분류·상태·작성 폼 ↔ 서버 저장 값. 서버 adminHomepageController와 같은 규칙
import { kstInput, type PostRow } from './homepage';

export type NoticeCategory = 'notice' | 'event' | 'recruit';
export const NOTICE_CATEGORIES: { value: NoticeCategory; label: string }[] = [
    { value: 'notice', label: '공지' },
    { value: 'event', label: '이벤트' },
    { value: 'recruit', label: '채용' },
];
// 비어 있는 예전 글은 공지
export const categoryOf = (c: string | null | undefined): NoticeCategory => (c === 'event' || c === 'recruit' ? c : 'notice');
export const categoryLabel = (c: string | null | undefined) => NOTICE_CATEGORIES.find(x => x.value === categoryOf(c))!.label;

export type NoticeRow = PostRow & {
    is_pinned: number;
    show_new: number;
    publish_at: string | null;
    view_count: number;
    seo_title?: string | null;
    seo_desc?: string | null;
};
export type NoticeFile = { id: number; name: string; size: number };

// 공개(게시됨)·비공개(임시 저장)·예약(게시 시각 전)
export type NoticeStatus = 'visible' | 'hidden' | 'scheduled';
export const NOTICE_STATUS_LABEL: Record<NoticeStatus, string> = { visible: '공개', hidden: '비공개', scheduled: '예약' };
export const noticeStatus = (r: Pick<NoticeRow, 'is_visible' | 'publish_at'>, now: number): NoticeStatus =>
    !r.is_visible ? 'hidden' : r.publish_at && new Date(r.publish_at).getTime() > now ? 'scheduled' : 'visible';

export type NoticeForm = {
    category: NoticeCategory;
    title: string;
    bodyHtml: string;
    isPinned: boolean;
    showNew: boolean;
    scheduled: boolean; // 예약 게시
    publishAt: string; // 'YYYY-MM-DDTHH:mm' 한국 시간
    seoTitle: string;
    seoDesc: string;
    files: NoticeFile[];
};

export const toNoticeForm = (r?: NoticeRow, files: NoticeFile[] = []): NoticeForm => ({
    category: categoryOf(r?.category),
    title: r?.title ?? '',
    bodyHtml: r?.body_html ?? '',
    isPinned: r?.is_pinned === 1,
    showNew: r ? r.show_new === 1 : true,
    scheduled: Boolean(r?.publish_at),
    publishAt: r?.publish_at ? kstInput(r.publish_at) : '',
    seoTitle: r?.seo_title ?? '',
    seoDesc: r?.seo_desc ?? '',
    files,
});

// publish: 게시하기(공개) / false: 임시 저장(비공개)
export const toNoticePayload = (f: NoticeForm, publish: boolean) => ({
    title: f.title.trim(),
    bodyHtml: f.bodyHtml,
    category: f.category,
    isVisible: publish,
    isPinned: f.isPinned,
    showNew: f.showNew,
    publishAt: f.scheduled ? f.publishAt : '',
    seoTitle: f.seoTitle.trim(),
    seoDesc: f.seoDesc.trim(),
    fileIds: f.files.map(x => x.id),
});

export function validateNotice(f: NoticeForm): string | null {
    if (!f.title.trim()) return '제목을 입력해 주세요.';
    if (f.scheduled && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(f.publishAt)) return '예약 일시를 입력해 주세요.';
    return null;
}

export const fileSizeText = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
