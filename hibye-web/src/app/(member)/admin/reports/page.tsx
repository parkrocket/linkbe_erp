import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ReportList } from '@/components/admin/reports/ReportList';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { Skeleton } from '@/components/ui/Skeleton';
import { requireMenuPage } from '@/lib/adminPage';
import { kstToday } from '@/lib/recruit';

export const metadata: Metadata = { title: '개선안 리포트 — 관리 — hibye' };

// /admin/reports — 개선안 리포트 신청 목록(시안 15-4). 문의 메뉴 권한으로 봄, 오늘(KST) 기준 D-n이라 요청마다
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    const access = await requireMenuPage('inquiries');
    if (!access) return <NoPermission menu="inquiries" />;
    await connection();
    return (
        <CanEdit value={access.canEdit}>
            <ReportList today={kstToday()} />
        </CanEdit>
    );
}
