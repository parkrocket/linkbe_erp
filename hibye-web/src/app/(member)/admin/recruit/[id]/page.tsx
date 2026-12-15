import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { JobFormLoader } from '@/components/admin/recruit/JobForm';
import { NoPermission } from '@/components/layout/NoPermission';
import { requireMenuPage } from '@/lib/adminPage';
import { CanEdit } from '@/components/ui/CanEdit';
import { Skeleton } from '@/components/ui/Skeleton';

export const metadata: Metadata = { title: '채용공고 수정 — 관리 — hibye' };

type Params = Promise<{ id: string }>;
type Search = Promise<{ saved?: string }>;

// /admin/recruit/<id> — 공고 수정(임시저장이면 이어서 쓰기)
export default function Page({ params, searchParams }: { params: Params; searchParams: Search }) {
    return (
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
            <Body params={params} searchParams={searchParams} />
        </Suspense>
    );
}

async function Body({ params, searchParams }: { params: Params; searchParams: Search }) {
    const access = await requireMenuPage('recruit');
    if (!access) return <NoPermission menu="recruit" />;
    const { id } = await params;
    const { saved } = await searchParams;
    if (!/^[1-9]\d{0,9}$/.test(id)) notFound();
    return (
        <CanEdit value={access.canEdit}>
            <JobFormLoader id={Number(id)} saved={saved} />
        </CanEdit>
    );
}
