import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { ClientsShell } from '@/components/work/clients/ClientList';
import { getCurrentUser, loginPath } from '@/lib/auth';
import { canClientSecret } from '@/lib/workDoc';

// /work/clients·/work/clients/[id] 공통 — 접속정보 권한 확인 후 목록|상세 틀(업체를 바꿔도 목록 유지)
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
    // 권한이 없으면 경비 화면으로 (API도 403이라 화면은 안내용)
    if (!canClientSecret(user)) redirect('/work/expense');
    return <ClientsShell>{children}</ClientsShell>;
}
