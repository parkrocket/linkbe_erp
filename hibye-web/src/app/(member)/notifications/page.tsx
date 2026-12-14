import type { Metadata } from 'next';
import { NotificationsPage } from '@/components/notifications/NotificationsPage';

export const metadata: Metadata = { title: '알림 — hibye' };

// /notifications — 로그인 확인은 (member) layout, 보이는 알림은 서버가 권한으로 고름
export default function Page() {
    return <NotificationsPage />;
}
