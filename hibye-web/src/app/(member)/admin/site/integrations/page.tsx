import type { Metadata } from 'next';
import { Suspense } from 'react';
import { IntegrationsPage } from '@/components/admin/site/IntegrationsPage';
import { Skeleton } from '@/components/ui/Skeleton';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '연동 — 사이트 설정 — hibye' };

// /admin/site/integrations — 외부 연결 상태·연결 테스트(관리자만)
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-72 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    const access = await requireMenuPage('site');
    if (!access) return <NoPermission menu="site" />;
    return (
        <CanEdit value={access.canEdit}>
            <IntegrationsPage />
        </CanEdit>
    );
}
