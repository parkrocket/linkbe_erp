import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { BlockedIpsPanel } from '@/components/admin/BlockedIpsPanel';
import { LoginProtectCard } from '@/components/admin/LoginProtectCard';
import { Skeleton } from '@/components/ui/Skeleton';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '차단 IP — 관리 — hibye' };

// /admin/blocked-ips — site 메뉴 권한(requireMenuPage)
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    const access = await requireMenuPage('site');
    if (!access) return <NoPermission menu="site" />;
    return (
        <CanEdit value={access.canEdit}>
            <AdminHeading title="사이트 설정" desc="hibye.kr 접속·로그인 보안을 관리해요. 관리자만 바꿀 수 있어요." />
            {/* 시안 35-1: 왼쪽 차단 IP | 오른쪽 로그인 보호 */}
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-5">
                <BlockedIpsPanel />
                <LoginProtectCard />
            </div>
        </CanEdit>
    );
}
