import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { ClientsShell } from '@/components/work/clients/ClientList';
import { getCurrentUser, loginPath } from '@/lib/auth';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { can } from '@/lib/perms';

// /work/clients·/work/clients/[id] 공통 — 거래처 접속정보 메뉴 권한 확인 후 목록|상세 틀(업체를 바꿔도 목록 유지)
export default function ClientsLayout({ children }: { children: ReactNode }) {
    return (
        <Suspense fallback={<Skeleton className="m-4 h-96 lg:m-10" />}>
            <Guard>{children}</Guard>
        </Suspense>
    );
}

async function Guard({ children }: { children: ReactNode }) {
    const user = await getCurrentUser();
    if (!user) redirect(await loginPath('/work/clients'));
    if (!can(user.perms, 'clients')) return <NoPermission menu="clients" />;
    return (
        <CanEdit value={can(user.perms, 'clients', 'edit')}>
            <ClientsShell>{children}</ClientsShell>
        </CanEdit>
    );
}
