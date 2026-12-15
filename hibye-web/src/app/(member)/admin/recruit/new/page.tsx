import type { Metadata } from 'next';
import { Suspense } from 'react';
import { JobFormLoader } from '@/components/admin/recruit/JobForm';
import { NoPermission } from '@/components/layout/NoPermission';
import { requireMenuPage } from '@/lib/adminPage';
import { Skeleton } from '@/components/ui/Skeleton';

export const metadata: Metadata = { title: '채용공고 등록 — 관리 — hibye' };

type Search = Promise<{ from?: string }>;

// /admin/recruit/new[?from=<id>] — 새 공고(복사해서 쓰기면 그 공고 내용으로 채움)
export default function Page({ searchParams }: { searchParams: Search }) {
    return (
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
            <Body searchParams={searchParams} />
        </Suspense>
    );
}

async function Body({ searchParams }: { searchParams: Search }) {
    const access = await requireMenuPage('recruit');
    if (!access) return <NoPermission menu="recruit" />;
    const { from } = await searchParams;
    const fromId = from && /^[1-9]\d{0,9}$/.test(from) ? Number(from) : undefined;
    return <JobFormLoader fromId={fromId} />;
}
