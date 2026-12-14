import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ShellLogo } from '@/components/layout/ShellParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: '로그인 — hibye' };

export default function LoginPage() {
    return (
        <div className="w-full max-w-[27.5rem] rounded-3xl bg-white p-7 sm:p-11">
            <ShellLogo dark={false} />
            <h1 className="mt-6 text-[26px] font-bold tracking-tight">로그인</h1>
            <p className="mt-2 mb-6 text-sm text-muted">링크비 구성원 계정으로 들어와요.</p>
            {/* useSearchParams 사용 컴포넌트는 Suspense 경계 필요 (cacheComponents) */}
            <Suspense fallback={<Skeleton className="h-48 w-full" />}>
                <LoginForm />
            </Suspense>
            <p className="mt-5 text-center text-sm text-muted">
                처음 오셨나요?{' '}
                <Link href="/register" className="font-semibold text-primary hover:underline">
                    회원가입
                </Link>
            </p>
            <p className="mt-5 rounded-xl bg-surface px-4 py-3 text-xs text-muted">승인된 계정만 들어올 수 있고, 계정이 비활성화되면 그 즉시 막혀요.</p>
        </div>
    );
}
