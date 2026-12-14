import { Suspense, type ReactNode } from 'react';
import { navFor, type NavPerms } from '@/lib/adminNav';
import { getAdminPendingCount, getCurrentUser, getNewInquiryCount, getShopAwaitingCount, getWorkPendingCount } from '@/lib/auth';
import { canManageHomepage } from '@/lib/homepage';
import { canApproveExpense } from '@/lib/work';
import { canClientSecret, canWorkDoc } from '@/lib/workDoc';
import type { User } from '@/lib/types';
import { MobileTabs, SectionTabs, ShellProvider, Sidebar, TopBar } from './ShellParts';

// 로그인 후 모든 화면의 공통 틀 — 왼쪽 사이드바(권한별 메뉴)·위쪽 막대·모바일 하단 탭
// 본문(children)은 Suspense 밖에 두어 사이드바를 기다리지 않고 그림(사용자·배지 조회만 Suspense)
export function AppShell({ children }: { children: ReactNode }) {
    return (
        <ShellProvider>
            <div data-app-shell className="flex min-h-screen flex-1 flex-col pb-16 lg:pb-0 lg:pl-60">
                <Suspense fallback={<SidebarFallback />}>
                    <SidebarWithUser />
                </Suspense>
                <TopBar />
                <Suspense>
                    <TabsWithUser />
                </Suspense>
                <div className="flex flex-1 flex-col">{children}</div>
                <MobileTabs />
            </div>
        </ShellProvider>
    );
}

const permsOf = (u: User): NavPerms => {
    const role = { user_role: u.user_role ?? 'member' };
    return {
        admin: u.user_role === 'admin',
        homepage: canManageHomepage({ ...role, homepage_access: u.homepage_access }),
        workDoc: canWorkDoc({ ...role, work_doc_access: u.work_doc_access }),
        clientSecret: canClientSecret({ ...role, client_secret_access: u.client_secret_access }),
    };
};

async function SidebarWithUser() {
    // API 장애면 메뉴 없이(본문은 각 화면·error.tsx가 안내)
    const user = await getCurrentUser().catch(() => null);
    if (!user) return <SidebarFallback />;
    const p = permsOf(user);
    const approver = canApproveExpense({ user_role: user.user_role ?? 'member', expense_approver: user.expense_approver });
    const [pending, inquiries, orders, expense] = await Promise.all([
        p.admin ? getAdminPendingCount() : 0,
        p.homepage ? getNewInquiryCount() : 0,
        p.homepage ? getShopAwaitingCount() : 0,
        approver ? getWorkPendingCount() : 0,
    ]);
    return <Sidebar groups={navFor(p)} badges={{ pending, inquiries, orders, expense }} userName={user.user_name} userSub={p.admin ? '관리자' : '직원'} />;
}

async function TabsWithUser() {
    const user = await getCurrentUser().catch(() => null);
    return user ? <SectionTabs groups={navFor(permsOf(user))} /> : null;
}

function SidebarFallback() {
    return <aside aria-hidden className="fixed inset-y-0 left-0 hidden w-60 bg-sidebar lg:block" />;
}
