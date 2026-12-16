import { HOMEPAGE_HOME } from '@/lib/adminNav';
import { getAdminPendingCount, getNewInquiryCount, getRecruitReviewCount, getShopAwaitingCount, getWorkPendingCount } from '@/lib/auth';
import type { User } from '@/lib/types';
import { can } from '@/lib/perms';
import { LeaveUsageTable, MyUpcomingCard, StaffCard, StatCards, TeamTodayCard, TodoCard, WeekLeavesCard, type Todo } from './HomeCards';

// 날짜는 한국 시간 고정 — 서버(UTC)와 브라우저 결과가 같아 서버에서 바로 렌더링
const DATE_LABEL = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });

// 로그인 후 '/' 홈(피그마 '관리자PC_01_홈') — 인사·숫자 카드 → 처리할 일 | 오늘 팀 근태·직원 현황 → 이번 주 근태 → 연차 사용 현황
// 권한에 따라 카드가 달라짐: 처리할 일은 맡은 일이 있는 사람만(없으면 다가오는 내 근태), 직원·주간·연차 표는 관리자만
export async function Dashboard({ user }: { user: User }) {
    const p = user.perms ?? {};
    const [canPending, canInquiries, canShop, approver, canContracts, canRecruit] = [can(p, 'pending'), can(p, 'inquiries'), can(p, 'shop'), can(p, 'expense', 'edit'), can(p, 'siteContracts'), can(p, 'recruit')];
    const [pending, inquiries, orders, expenses, applicants] = await Promise.all([
        canPending ? getAdminPendingCount() : 0,
        canInquiries ? getNewInquiryCount() : 0,
        canShop ? getShopAwaitingCount() : 0,
        approver ? getWorkPendingCount() : 0,
        canRecruit ? getRecruitReviewCount() : 0, // 서류 검토 대기 = 새 지원자(사이드바 배지와 같은 수)
    ]);
    const todos: Todo[] = [
        ...(canPending ? [{ tag: '직원', text: `가입 승인 대기 ${pending}명`, count: pending, href: '/admin/pending', tone: 'violet' as const }] : []),
        ...(canInquiries ? [{ tag: '문의', text: `새 문의 ${inquiries}건`, count: inquiries, href: HOMEPAGE_HOME, tone: 'blue' as const }] : []),
        ...(canShop ? [{ tag: '결제', text: `무통장 입금 확인 ${orders}건`, count: orders, href: '/admin/homepage/orders', tone: 'amber' as const }] : []),
        ...(approver ? [{ tag: '경비', text: `경비 승인 대기 ${expenses}건`, count: expenses, href: '/work/expense', tone: 'amber' as const }] : []),
        ...(canRecruit ? [{ tag: '채용', text: `새 지원자 ${applicants}명`, count: applicants, href: '/admin/recruit/applicants', tone: 'blue' as const }] : []),
    ];
    const hasTodo = canPending || canInquiries || canShop || approver || canContracts || canRecruit;

    return (
        <main className="flex w-full flex-1 flex-col gap-4 px-4 py-6 lg:gap-5 lg:px-10 lg:py-8">
            <div>
                <h1 className="text-2xl font-bold tracking-tight text-ink lg:text-[28px]">{user.user_name}님, 좋은 하루예요</h1>
                <p className="mt-1.5 text-sm text-muted">{DATE_LABEL.format(new Date())} · 오늘 처리할 일과 팀 근태를 한눈에 봐요.</p>
            </div>
            <StatCards stip={user.user_stip ?? null} vaca={user.user_vaca ?? null} />
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-5">
                {hasTodo ? <TodoCard items={todos} withContracts={canContracts} /> : <MyUpcomingCard />}
                <div className="flex flex-col gap-4 lg:gap-5">
                    <TeamTodayCard cpId={user.cp_id} />
                    {can(p, 'members') && <StaffCard />}
                </div>
            </div>
            {can(p, 'leaves') && <WeekLeavesCard />}
            {can(p, 'balances') && <LeaveUsageTable />}
        </main>
    );
}
