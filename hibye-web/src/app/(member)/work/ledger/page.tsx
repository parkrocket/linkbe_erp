import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { LedgerPage } from '@/components/work/ledger/LedgerPage';
import { NoPermission } from '@/components/layout/NoPermission';
import { can } from '@/lib/perms';
import { CanEdit } from '@/components/ui/CanEdit';
import { getCurrentUser } from '@/lib/auth';

export const metadata: Metadata = { title: '매출/매입 — hibye' };

// /work/ledger — 매출/매입 장부 (업무 문서 권한자만)
export default function LedgerRoute() {
    return (
        <Suspense fallback={<Fallback />}>
            <Ledger />
        </Suspense>
    );
}

async function Ledger() {
    const user = await getCurrentUser();
    if (!user) redirect('/login?redirect=/work/ledger');
    if (!can(user.perms, 'ledger')) return <NoPermission menu="ledger" />;
    return (
        <CanEdit value={can(user.perms, 'ledger', 'edit')}>
            <LedgerPage />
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
