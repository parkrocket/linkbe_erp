import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { JobList } from '@/components/admin/recruit/JobList';
import { Skeleton } from '@/components/ui/Skeleton';
import { NoPermission } from '@/components/layout/NoPermission';
import { requireMenuPage } from '@/lib/adminPage';
import { CanEdit } from '@/components/ui/CanEdit';
import { kstToday } from '@/lib/recruit';

export const metadata: Metadata = { title: '채용공고 — 관리 — hibye' };

// /admin/recruit — 채용 메뉴 권한(requireMenuPage). 오늘(KST) 기준 D-n을 그려서 요청마다
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    const access = await requireMenuPage('recruit');
    if (!access) return <NoPermission menu="recruit" />;
    await connection();
    return (
        <CanEdit value={access.canEdit}>
            <JobList today={kstToday()} />
        </CanEdit>
    );
}
