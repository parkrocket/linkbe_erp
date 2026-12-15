import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { BalancesTab } from '@/components/admin/BalancesTab';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '연차·휴가 — 관리 — hibye' };

// /admin/balances — balances 메뉴 권한(requireMenuPage)
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    const access = await requireMenuPage('balances');
    if (!access) return <NoPermission menu="balances" />;
    return (
        <CanEdit value={access.canEdit}>
            <AdminHeading title="연차·휴가" desc="남은 연차·휴가 일수를 고치고 기록을 확인해요. 연차는 0.25일 단위, 휴가는 하루 단위예요." />
            <Card><BalancesTab /></Card>
        </CanEdit>
    );
}
