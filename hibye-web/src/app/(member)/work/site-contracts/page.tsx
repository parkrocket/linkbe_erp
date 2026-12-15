import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { SiteContractPage } from '@/components/work/site-contract/SiteContractPage';
import { NoPermission } from '@/components/layout/NoPermission';
import { can } from '@/lib/perms';
import { CanEdit } from '@/components/ui/CanEdit';
import { getCurrentUser } from '@/lib/auth';

export const metadata: Metadata = { title: '계약 관리 — hibye' };

// /work/site-contracts — 업체별 홈페이지 계약 기간 (업무 문서 권한자만)
export default function SiteContractRoute() {
    return (
        <Suspense fallback={<Fallback />}>
            <SiteContracts />
        </Suspense>
    );
}

async function SiteContracts() {
    const user = await getCurrentUser();
    if (!user) redirect('/login?redirect=/work/site-contracts');
    if (!can(user.perms, 'siteContracts')) return <NoPermission menu="siteContracts" />;
    return (
        <CanEdit value={can(user.perms, 'siteContracts', 'edit')}>
            <SiteContractPage />
        </CanEdit>
    );
}

function Fallback() {
    return (
        <main className="mx-auto w-full max-w-page flex-1 px-4 py-10">
            <Skeleton className="mb-6 h-8 w-40" />
            <Skeleton className="h-96 w-full" />
        </main>
    );
}
