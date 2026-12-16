import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ApplicantBoard } from '@/components/admin/recruit/ApplicantBoard';
import { NoPermission } from '@/components/layout/NoPermission';
import { requireMenuPage } from '@/lib/adminPage';
import { CanEdit } from '@/components/ui/CanEdit';
import { Skeleton } from '@/components/ui/Skeleton';

export const metadata: Metadata = { title: '지원자 관리 — 관리 — hibye' };

type Search = Promise<{ job?: string }>;

// /admin/recruit/applicants[?job=<id>] — 공고별 지원자 단계 관리(관리자·홈페이지 권한자)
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
    const { job } = await searchParams;
    return (
        <CanEdit value={access.canEdit}>
            <ApplicantBoard jobId={job === 'pool' ? 'pool' : job && /^[1-9]\d{0,9}$/.test(job) ? Number(job) : null} />
        </CanEdit>
    );
}
