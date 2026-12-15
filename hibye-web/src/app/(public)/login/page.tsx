import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ShellLogo } from '@/components/layout/ShellParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: '로그인 — hibye' };

export default function LoginPage() {
    return (
        <div className="w-full max-w-[27.5rem] rounded-3xl bg-white p-7 sm:p-11">
            <ShellLogo dark={false} />
            {/* 제목·안내도 LoginForm 안(2단계 인증 단계로 바뀜). useSearchParams 사용 컴포넌트는 Suspense 경계 필요 (cacheComponents) */}
            <Suspense fallback={<Skeleton className="h-48 w-full" />}>
                <LoginForm />
            </Suspense>
        </div>
    );
}
