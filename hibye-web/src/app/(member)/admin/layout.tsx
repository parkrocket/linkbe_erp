import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { getCurrentUser, loginPath } from '@/lib/auth';
import { canManageHomepage } from '@/lib/homepage';

// /admin/* — 로그인·관리 권한(관리자 또는 홈페이지 권한) 확인. 메뉴는 공통 사이드바(AppShell), 관리자 전용 화면은 각 page가 다시 확인
export default function AdminLayout({ children }: { children: ReactNode }) {
    return (
        <Suspense fallback={<Skeleton className="m-4 h-96 lg:m-10" />}>
            <Guard>{children}</Guard>
        </Suspense>
    );
}

async function Guard({ children }: { children: ReactNode }) {
    const user = await getCurrentUser();
    if (!user) redirect(await loginPath('/admin'));
    if (!canManageHomepage({ user_role: user.user_role ?? 'member', homepage_access: user.homepage_access })) redirect('/');
    return <main className="w-full flex-1 px-4 py-6 lg:px-10 lg:py-8">{children}</main>;
}
