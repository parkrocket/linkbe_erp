import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ReportEditorLoader } from '@/components/admin/reports/ReportEditor';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { Skeleton } from '@/components/ui/Skeleton';
import { requireMenuPage } from '@/lib/adminPage';
import { kstToday } from '@/lib/recruit';

export const metadata: Metadata = { title: '개선안 리포트 작성 — 관리 — hibye' };

type Params = Promise<{ id: string }>;

// /admin/reports/<id> — 리포트 작성(시안 15-5). 보기 권한만이면 저장·다시 진단 숨김
export default function Page({ params }: { params: Params }) {
    return (
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
            <Body params={params} />
        </Suspense>
    );
}

async function Body({ params }: { params: Params }) {
    const access = await requireMenuPage('inquiries');
    if (!access) return <NoPermission menu="inquiries" />;
    const { id } = await params;
    if (!/^[1-9]\d{0,9}$/.test(id)) notFound();
    await connection();
    return (
        <CanEdit value={access.canEdit}>
            <ReportEditorLoader id={Number(id)} today={kstToday()} />
        </CanEdit>
    );
}
