import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { MembersScreen } from '@/components/admin/UserScreens';
import { Skeleton } from '@/components/ui/Skeleton';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '직원 관리 — 관리 — hibye' };

// /admin/members — members 메뉴 권한(requireMenuPage)
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    const access = await requireMenuPage('members');
    if (!access) return <NoPermission menu="members" />;
    const { user } = access;
    return (
        <CanEdit value={access.canEdit}>
            <AdminHeading title="직원" desc="직원 정보·상태를 관리해요(메뉴 권한은 계정·권한). 모든 조치는 #hibye-관리에 기록돼요." />
            <MembersScreen myUserId={user.user_id} />
        </CanEdit>
    );
}
