import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { ContractView } from '@/components/work/contract/ContractView';
import { NoPermission } from '@/components/layout/NoPermission';
import { can } from '@/lib/perms';
import { CanEdit } from '@/components/ui/CanEdit';
import { getCurrentUser } from '@/lib/auth';

export const metadata: Metadata = { title: '견적·계약서 — hibye' };

// /work/contracts/[id] — 상세(보기·수정·삭제)
export default function ContractRoute({ params }: { params: Promise<{ id: string }> }) {
    return (
        <Suspense fallback={<Skeleton className="mx-auto mt-10 h-96 w-full max-w-page" />}>
            <Contract params={params} />
        </Suspense>
    );
}

async function Contract({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) redirect(`/login?redirect=/work/contracts/${encodeURIComponent(id)}`);
    if (!can(user.perms, 'contracts')) return <NoPermission menu="contracts" />;
    return (
        <CanEdit value={can(user.perms, 'contracts', 'edit')}>
            <ContractView id={id} />
        </CanEdit>
    );
}
