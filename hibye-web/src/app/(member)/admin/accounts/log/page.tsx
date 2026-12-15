import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuditLog } from '@/components/admin/accounts/AuditLog';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { NoPermission } from '@/components/layout/NoPermission';
import { Skeleton } from '@/components/ui/Skeleton';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '변경 기록 — 관리 — hibye' };

// /admin/accounts/log — 변경 기록(피그마 36). 최고 관리자만
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    const access = await requireMenuPage('accounts');
    if (!access) return <NoPermission menu="accounts" />;
    return (
        <>
            <AdminHeading title="계정 · 권한" desc="누가 언제 무엇을 바꿨는지 모든 기록을 남겨요. 기록은 지울 수 없어요." />
            <AuditLog />
        </>
    );
}
