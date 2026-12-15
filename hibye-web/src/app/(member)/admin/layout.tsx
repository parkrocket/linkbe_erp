import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { getCurrentUser, loginPath } from '@/lib/auth';

// /admin/* — 로그인 확인. 메뉴 권한은 각 page(requireMenuPage — layout은 화면을 옮겨도 다시 안 그려짐)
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
    return <main className="w-full flex-1 px-4 py-6 lg:px-10 lg:py-8">{children}</main>;
}
