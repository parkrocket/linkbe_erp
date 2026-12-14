import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { JobList } from '@/components/admin/recruit/JobList';
import { Skeleton } from '@/components/ui/Skeleton';
import { kstToday } from '@/lib/recruit';

export const metadata: Metadata = { title: '채용공고 — 관리 — hibye' };

// /admin/recruit — 관리자·홈페이지 권한자(admin layout이 확인). 오늘(KST) 기준 D-n을 그려서 요청마다
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    await connection();
    return <JobList today={kstToday()} />;
}
