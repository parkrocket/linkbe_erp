import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { NotificationsPage } from '@/components/notifications/NotificationsPage';
import { Skeleton } from '@/components/ui/Skeleton';

export const metadata: Metadata = { title: '알림 — hibye' };

// /notifications — 로그인 확인은 (member) layout, 보이는 알림은 서버가 권한으로 고름
// 화면이 지금 시각(Date.now)으로 '10분 전'을 계산하므로 미리 그리지 않고 요청마다(cacheComponents)
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="m-4 h-64 lg:m-10" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    await connection();
    return <NotificationsPage />;
}
