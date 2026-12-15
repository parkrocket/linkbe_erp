import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SiteSettingsPage } from '@/components/admin/site/SiteSettingsPage';
import { Skeleton } from '@/components/ui/Skeleton';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '사이트 설정 — 관리 — hibye' };

// /admin/site — 회사 정보·검색 노출(관리자만 — 홈페이지 권한자는 문의함으로)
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
            <SiteSettingsPage />
        </CanEdit>
    );
}
