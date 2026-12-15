import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { SecretKeyPanel } from '@/components/admin/SecretKeyPanel';
import { Skeleton } from '@/components/ui/Skeleton';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '암호화 키 — 관리 — hibye' };

// /admin/security — accounts 메뉴 권한(requireMenuPage)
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
        <CanEdit value={access.canEdit}>
            <AdminHeading title="업무 설정" desc="견적·계약서·장부에 쓰는 기준을 관리해요." />
            <SecretKeyPanel />
        </CanEdit>
    );
}
