import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { navFor } from '@/lib/adminNav';
import { getAdminPendingCount, getCurrentUser, getSlackState, getNewInquiryCount, getRecruitReviewCount, getReportReceivedCount, getShopAwaitingCount, getWorkPendingCount } from '@/lib/auth';
import { can } from '@/lib/perms';
import { MobileTabs, SectionTabs, ShellProvider, Sidebar, TopBar } from './ShellParts';
import { FeedbackHost } from '@/components/ui/Feedback';

// 로그인 후 모든 화면의 공통 틀 — 왼쪽 사이드바(권한별 메뉴)·위쪽 막대·모바일 하단 탭
// 본문(children)은 Suspense 밖에 두어 사이드바를 기다리지 않고 그림(사용자·배지 조회만 Suspense)
export function AppShell({ children }: { children: ReactNode }) {
    return (
        <ShellProvider>
            <div data-app-shell className="flex min-h-screen flex-1 flex-col pb-16 lg:pb-0 lg:pl-60">
                <Suspense fallback={<SidebarFallback />}>
                    <SidebarWithUser />
                </Suspense>
                <TopBar
                    slack={
                        <Suspense fallback={null}>
                            <SlackWithUser />
                        </Suspense>
                    }
                />
                <Suspense>
                    <TabsWithUser />
                </Suspense>
                <div className="flex flex-1 flex-col">{children}</div>
                {/* 지금 주소를 읽는 조각은 Suspense 안에(미리 그리기 — cacheComponents) */}
                <Suspense>
                    <MobileTabs />
                </Suspense>
                {/* 저장 완료 알림·삭제 확인·로그인 만료(피그마 49·55·56) */}
                <FeedbackHost />
            </div>
        </ShellProvider>
    );
}

async function SidebarWithUser() {
    // API 장애면 메뉴 없이(본문은 각 화면·error.tsx가 안내)
    const user = await getCurrentUser().catch(() => null);
    if (!user) return <SidebarFallback />;
    const p = user.perms ?? {};
    // 배지는 그 메뉴 권한이 있을 때만(경비는 승인할 수 있는 사람)
    const [pending, inquiries, orders, expense, recruit, reports] = await Promise.all([
        can(p, 'pending') ? getAdminPendingCount() : 0,
        can(p, 'inquiries') ? getNewInquiryCount() : 0,
        can(p, 'shop') ? getShopAwaitingCount() : 0,
        can(p, 'expense', 'edit') ? getWorkPendingCount() : 0,
        can(p, 'recruit') ? getRecruitReviewCount() : 0,
        can(p, 'inquiries') ? getReportReceivedCount() : 0,
    ]);
    return <Sidebar groups={navFor(p)} badges={{ pending, inquiries, orders, expense, recruit, reports }} userName={user.user_name} userSub={user.user_role === 'admin' ? '최고 관리자' : '직원'} />;
}

// 'Slack 알림 연결됨' — 사이트 설정 권한자만(연동 상태 API 결과)
async function SlackWithUser() {
    const user = await getCurrentUser().catch(() => null);
    if (!user || !can(user.perms ?? {}, 'site')) return null;
    const state = await getSlackState();
    if (!state) return null;
    return state === 'ok' ? (
        <span className="hidden text-[13px] font-semibold text-approved-fg md:inline">Slack 알림 연결됨</span>
    ) : (
        <Link href="/admin/site/integrations" className="hidden text-[13px] font-semibold text-pending-fg hover:underline md:inline">
            Slack 연결 필요
        </Link>
    );
}

async function TabsWithUser() {
    const user = await getCurrentUser().catch(() => null);
    return user ? <SectionTabs groups={navFor(user.perms ?? {})} /> : null;
}

function SidebarFallback() {
    return <aside aria-hidden className="fixed inset-y-0 left-0 hidden w-60 bg-sidebar lg:block" />;
}
