import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { BoardList } from '@/components/work/board/BoardList';
import { NoPermission } from '@/components/layout/NoPermission';
import { can } from '@/lib/perms';
import { CanEdit } from '@/components/ui/CanEdit';
import { getCurrentUser } from '@/lib/auth';

export const metadata: Metadata = { title: '바이럴 — hibye' };

// /work/viral — 바이럴 게시판 목록 (업무 문서 권한자만)
export default function ViralRoute() {
    return (
        <Suspense fallback={<Fallback />}>
            <Viral />
        </Suspense>
    );
}

async function Viral() {
    const user = await getCurrentUser();
    if (!user) redirect('/login?redirect=/work/viral');
    if (!can(user.perms, 'contracts')) return <NoPermission menu="contracts" />;
    return (
        <CanEdit value={can(user.perms, 'contracts', 'edit')}>
            <BoardList />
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
