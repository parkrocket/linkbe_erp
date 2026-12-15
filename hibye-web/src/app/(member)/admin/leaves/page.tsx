import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { LeavesTab } from '@/components/admin/LeavesTab';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '근태 — 관리 — hibye' };

// /admin/leaves — leaves 메뉴 권한(requireMenuPage)
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    const access = await requireMenuPage('leaves');
    if (!access) return <NoPermission menu="leaves" />;
    return (
        <CanEdit value={access.canEdit}>
            <AdminHeading title="근태 현황" desc="월별 근태를 보고, 오늘 이후 근태를 대신 취소해요." />
            <Card><LeavesTab /></Card>
        </CanEdit>
    );
}
