import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { SecretKeyPanel } from '@/components/admin/SecretKeyPanel';
import { Skeleton } from '@/components/ui/Skeleton';
import { requireAdminPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '암호화 키 — 관리 — hibye' };

// /admin/security — 관리자 전용 (홈페이지 권한자는 문의함으로)
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    await requireAdminPage();
    return (
        <>
            <AdminHeading title="업무 설정" desc="견적·계약서·장부에 쓰는 기준을 관리해요." />
            <SecretKeyPanel />
        </>
    );
}
