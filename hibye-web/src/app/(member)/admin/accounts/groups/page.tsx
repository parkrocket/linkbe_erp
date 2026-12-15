import type { Metadata } from 'next';
import { Suspense } from 'react';
import { GroupEditor } from '@/components/admin/accounts/GroupEditor';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { NoPermission } from '@/components/layout/NoPermission';
import { Skeleton } from '@/components/ui/Skeleton';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '권한 묶음 — 관리 — hibye' };

// /admin/accounts/groups — 권한 묶음(피그마 32·32-1). 최고 관리자만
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
            <AdminHeading title="계정 · 권한" desc="권한 묶음은 처음 줄 때의 기본값이에요. 묶음을 고치면 그 묶음을 쓰는 모든 계정에 반영되고, 계정별로 더하거나 뺀 메뉴는 그대로 유지돼요." />
            <GroupEditor />
        </>
    );
}
