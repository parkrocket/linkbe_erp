import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ReportSettingsPage } from '@/components/admin/site/ReportSettingsPage';
import { Skeleton } from '@/components/ui/Skeleton';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '무료 점검 · 리포트 — 사이트 설정 — hibye' };

// /admin/site/report — 무료 점검 횟수·리포트 신청·발송 기한·리포트와 메일 연락처(시안 34-2, 사이트 설정 권한)
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    const access = await requireMenuPage('site');
    if (!access) return <NoPermission menu="site" />;
    return (
        <CanEdit value={access.canEdit}>
            <ReportSettingsPage />
        </CanEdit>
    );
}
