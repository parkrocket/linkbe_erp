import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { OrgTab } from '@/components/admin/OrgTab';
import { Skeleton } from '@/components/ui/Skeleton';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '조직 — 관리 — hibye' };

// /admin/org — org 메뉴 권한(requireMenuPage)
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    const access = await requireMenuPage('org');
    if (!access) return <NoPermission menu="org" />;
    return (
        <CanEdit value={access.canEdit}>
            <AdminHeading title="조직" desc="부서와 직급을 관리해요. 순서는 화살표로 바꾸고, 사용 중인 항목은 지울 수 없어요." />
            <OrgTab />
        </CanEdit>
    );
}
