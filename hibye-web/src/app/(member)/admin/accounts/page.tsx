import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AccountList } from '@/components/admin/accounts/AccountList';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { NoPermission } from '@/components/layout/NoPermission';
import { Skeleton } from '@/components/ui/Skeleton';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '계정·권한 — 관리 — hibye' };

// /admin/accounts — 직원 계정(피그마 29·31). 최고 관리자만(accounts 메뉴). ?open=<mbNo>면 그 계정 편집(권한 요청 알림에서 옴)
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
            <AdminHeading title="계정 · 권한" desc="모든 구성원은 같은 관리자 로그인을 써요. 권한을 더해 주면 그 메뉴가 열려요. 최고 관리자만 볼 수 있어요." />
            <AccountList myEmail={access.user.user_id} />
        </>
    );
}
