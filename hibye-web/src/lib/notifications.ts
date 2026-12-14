// 웹 알림 — 서버 /api/notifications 응답 모양과 시간 표기(KST)
export type NotificationCategory = 'inquiry' | 'leave' | 'pay' | 'contract' | 'system' | 'recruit';
export type NotificationItem = { id: number; category: NotificationCategory; title: string; body: string; href: string; createdAt: string; read: boolean };
export type UnreadCount = { count: number; byCategory: Partial<Record<NotificationCategory, number>> };

export const CATEGORY_LABEL: Record<NotificationCategory, string> = { inquiry: '문의', leave: '근태', pay: '결제', contract: '계약', system: '시스템', recruit: '채용' };
export const CATEGORY_TONE: Record<NotificationCategory, 'pending' | 'approved' | 'rejected' | 'info' | 'neutral'> = {
    inquiry: 'info',
    leave: 'pending',
    pay: 'approved',
    contract: 'rejected',
    system: 'neutral',
    recruit: 'info',
};

const KST = 9 * 3600 * 1000;
const DAY = 24 * 3600 * 1000;
// KST 날짜 번호(1970-01-01부터 며칠째)
const kstDay = (ms: number) => Math.floor((ms + KST) / DAY);
const pad = (n: number) => String(n).padStart(2, '0');

// 1분 안 '방금', 1시간 안 'N분 전', 오늘 'N시간 전', 어제 '어제 HH:mm', 그 전 'MM/DD'
export function timeLabel(createdAt: string, now: number): string {
    const t = Date.parse(createdAt);
    const diff = now - t;
    if (kstDay(t) === kstDay(now)) {
        if (diff < 60 * 1000) return '방금';
        if (diff < 3600 * 1000) return `${Math.floor(diff / 60000)}분 전`;
        return `${Math.floor(diff / 3600000)}시간 전`;
    }
    const d = new Date(t + KST);
    if (kstDay(t) === kstDay(now) - 1) return `어제 ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
    return `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`;
}

// 알림 화면 묶음 — 이번 주는 월요일부터(KST)
export function dayGroup(createdAt: string, now: number): '오늘' | '어제' | '이번 주' | '이전' {
    const day = kstDay(Date.parse(createdAt));
    const today = kstDay(now);
    if (day === today) return '오늘';
    if (day === today - 1) return '어제';
    const weekday = (new Date(now + KST).getUTCDay() + 6) % 7; // 월=0
    return day >= today - weekday ? '이번 주' : '이전';
}
