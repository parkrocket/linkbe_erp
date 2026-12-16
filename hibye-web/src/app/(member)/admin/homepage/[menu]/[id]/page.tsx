import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { NoticeEditorLoader } from '@/components/admin/homepage/NoticeEditor';
import { NoPermission } from '@/components/layout/NoPermission';
import { CanEdit } from '@/components/ui/CanEdit';
import { Skeleton } from '@/components/ui/Skeleton';
import { requireMenuPage } from '@/lib/adminPage';

type Params = Promise<{ menu: string; id: string }>;

export const metadata: Metadata = { title: '공지 쓰기 — 관리 — hibye' };

// /admin/homepage/notice/new · /admin/homepage/notice/<id> — 공지 전체 화면 작성(피그마 '관리자PC_46-1'). 다른 메뉴는 404
export default function Page({ params }: { params: Params }) {
    return (
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
            <Body params={params} />
        </Suspense>
    );
}

async function Body({ params }: { params: Params }) {
    const { menu, id } = await params;
    if (menu !== 'notice' || (id !== 'new' && !/^[1-9]\d{0,9}$/.test(id))) notFound();
    const access = await requireMenuPage('board');
    if (!access) return <NoPermission menu="board" />;
    if (id === 'new' && !access.canEdit) redirect('/admin/homepage/notice'); // 보기 권한만이면 목록으로
    return (
        <CanEdit value={access.canEdit}>
            <NoticeEditorLoader id={id === 'new' ? undefined : Number(id)} />
        </CanEdit>
    );
}
