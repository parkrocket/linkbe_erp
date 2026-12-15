import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { PendingScreen } from '@/components/admin/UserScreens';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { requireMenuPage } from '@/lib/adminPage';

export const metadata: Metadata = { title: '가입 승인 — 관리 — hibye' };

// /admin/pending — pending 메뉴 권한(requireMenuPage)
export default function Page() {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body />
        </Suspense>
    );
}

async function Body() {
    const access = await requireMenuPage('pending');
    if (!access) return <NoPermission menu="pending" />;
    return (
        <CanEdit value={access.canEdit}>
            <AdminHeading title="가입 승인" desc="회원가입 신청을 확인하고 승인해요. 승인된 계정만 들어올 수 있어요. 모든 조치는 #hibye-관리에 기록돼요." />
            <PendingScreen />
            {/* 시안 '관리자PC_10_가입_승인' 아래 안내 — 지금 동작 기준 */}
            <Card title="승인할 때 확인할 것" className="mt-4 lg:mt-5">
                <ul className="flex flex-col gap-1.5 text-sm leading-relaxed text-muted">
                    <li>· 승인하면 바로 로그인해서 웹·Slack으로 근태를 신청할 수 있어요.</li>
                    <li>· 입사일·부서·직급·고용형태는 승인 뒤 &apos;직원&apos; 화면의 &apos;수정&apos;에서 고쳐요. 올해 입사자는 매달 1일 월차가 자동으로 더해져요.</li>
                    <li>· 거절한 이메일로는 다시 가입할 수 없어요. 필요하면 &apos;직원&apos; 화면에서 다시 승인하거나 신청을 삭제해요.</li>
                </ul>
            </Card>
        </CanEdit>
    );
}
