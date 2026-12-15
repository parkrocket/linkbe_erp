import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { AdminHeading } from '@/components/admin/AdminHeading';
import { HomepagePanel } from '@/components/admin/homepage/HomepageTab';
import { Skeleton } from '@/components/ui/Skeleton';
import { NoPermission } from '@/components/layout/NoPermission';
import { requireMenuPage } from '@/lib/adminPage';
import { menuForPath } from '@/lib/perms';
import { CanEdit } from '@/components/ui/CanEdit';
import { HOMEPAGE_MENUS, isHomepageMenu, type HomepageMenu } from '@/lib/adminNav';

type Params = Promise<{ menu: string }>;

// 화면 제목·설명(피그마 '관리자PC_15~19·46') — 한 메뉴 안의 화면(탭)은 같은 제목
const BOARD = ['게시판', '공지사항·포트폴리오·자주 묻는 질문을 관리해요.'] as const;
const PAY = ['개인결제', '개인결제 페이지에서 들어온 결제를 확인해요. 무통장입금은 입금을 확인한 뒤 완료 처리해요.'] as const;
const POPUP = ['팝업·안내 페이지', '메인 팝업과 개인정보처리방침·이용약관처럼 주소가 정해진 페이지를 관리해요.'] as const;
const HEADINGS: Record<HomepageMenu, readonly [string, string]> = {
    inquiries: ['문의', '상담 신청·견적 요청·1:1 문의를 한곳에서 처리해요.'],
    orders: PAY,
    products: PAY,
    customers: PAY,
    notice: BOARD,
    portfolio: BOARD,
    faq: BOARD,
    popup: POPUP,
    pages: POPUP,
};

// 브라우저 탭 제목에 메뉴 이름(문의함·주문 등) — 탭 여러 개를 띄워도 구분되게
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
    const { menu } = await params;
    const label = HOMEPAGE_MENUS.find(m => m.key === menu)?.label ?? '홈페이지';
    return { title: `${label} — 관리 — hibye` };
}

// /admin/homepage/<메뉴> — 메뉴 권한(requireMenuPage). 없는 메뉴는 404
export default function Page({ params }: { params: Params }) {
    return (
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <Body params={params} />
        </Suspense>
    );
}

async function Body({ params }: { params: Params }) {
    const { menu } = await params;
    if (!isHomepageMenu(menu)) notFound();
    const key = menuForPath(`/admin/homepage/${menu}`)!; // 문의·개인결제·게시판·팝업 메뉴
    const access = await requireMenuPage(key);
    if (!access) return <NoPermission menu={key} />;
    const [title, desc] = HEADINGS[menu];
    return (
        <CanEdit value={access.canEdit}>
            <AdminHeading title={title} desc={desc} />
            <div className="flex flex-col gap-4 lg:gap-5">
                <HomepagePanel menu={menu} />
            </div>
        </CanEdit>
    );
}
