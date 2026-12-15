import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { SettingsPanel } from '@/components/work/settings/SettingsPage';
import { isWorkSettingsTab } from '@/lib/adminNav';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { requireMenuPage } from '@/lib/adminPage';

type Params = Promise<{ tab: string }>;

export const metadata: Metadata = { title: '업무 설정 — 관리 — hibye' };

// /admin/work/<탭> — 업무 설정(관리자 전용). 없는 탭은 404
export default function Page({ params }: { params: Params }) {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body params={params} />
        </Suspense>
    );
}

async function Body({ params }: { params: Params }) {
    const access = await requireMenuPage('workSettings');
    if (!access) return <NoPermission menu="workSettings" />;
    const { tab } = await params;
    if (!isWorkSettingsTab(tab)) notFound();
    return (
        <CanEdit value={access.canEdit}>
            <AdminHeading title="업무 설정" desc="견적·계약서·장부에 쓰는 기준을 관리해요." />
            {/* 양식은 목록|편집 두 카드를 스스로 그림 */}
            {tab === 'docs' ? (
                <SettingsPanel tab={tab} />
            ) : (
                <Card>
                    <SettingsPanel tab={tab} />
                </Card>
            )}
        </CanEdit>
    );
}
