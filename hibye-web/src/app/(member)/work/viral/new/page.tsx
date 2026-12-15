import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { BoardForm } from '@/components/work/board/BoardForm';
import { NoPermission } from '@/components/layout/NoPermission';
import { can } from '@/lib/perms';
import { getCurrentUser } from '@/lib/auth';

export const metadata: Metadata = { title: '새 글 — hibye' };

// /work/viral/new — 새 글 쓰기
export default function NewViralRoute() {
    return (
        <Suspense
            fallback={
                <Skeleton className="mx-auto mt-10 h-96 w-full max-w-page" />
            }
        >
            <NewViral />
        </Suspense>
    );
}

async function NewViral() {
    const user = await getCurrentUser();
    if (!user) redirect('/login?redirect=/work/viral/new');
    if (!can(user.perms, 'contracts')) return <NoPermission menu="contracts" />;
    if (!can(user.perms, 'contracts', 'edit')) redirect('/work/viral'); // 보기 권한만이면 새로 만들기 대신 목록
    return (
        <>
            <main className="mx-auto w-full max-w-page flex-1 px-4 py-8">
                <h1 className="mb-5 text-2xl font-bold">새 글</h1>
                <BoardForm />
            </main>
        </>
    );
}
