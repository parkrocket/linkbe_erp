'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import type { AdminUser, OrgLists } from '@/components/admin/adminApi';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { dayLabel, leaveUsage, upcomingAnniversaries, weekdaysOf, type AnniversaryUser } from '@/lib/adminDashboard';
import type { AdminLeave } from '@/lib/adminLeaves';
import type { BalanceRow } from '@/lib/balance';
import { LEAVE_TYPES, summarizeTeamLeave, toDays, upcomingLeaves } from '@/lib/leave';
import { kstDate } from '@/lib/schedule';
import { leftBadge, type SiteContract } from '@/lib/siteContract';
import type { GtwRecord, VacationRecord } from '@/lib/types';
import type { ExpenseItem } from '@/lib/work';
import { LeaveBadge } from './LeaveBadge';
import { todayString, useApiData } from './useApiData';

// 홈(피그마 '관리자PC_01_홈') 카드들 — 숫자 카드·처리할 일·오늘 팀 근태·직원 현황·이번 주 근태·연차 사용 현황
// 모두 기존 API를 읽기만 함. 카드마다 불러오기·실패를 따로 표시(한 카드 실패가 다른 카드에 번지지 않게)

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const days = (n: number) => `${toDays(n)}일`;

const MoreLink = ({ href, children }: { href: string; children: ReactNode }) => (
    <Link href={href} className="text-[13px] font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
        {children} →
    </Link>
);

// ── 숫자 카드 4개: 남은 연차·남은 휴가·이번 달 재택·내 경비 ──
type Summary = { usedStip: number; plannedStip: number; homeThisMonth: number; homeLimit: number };

// withExpense: 홈은 내 경비까지 4장, 근태 화면은 근태 3장
export function StatCards({ stip, vaca, withExpense = true }: { stip: number | string | null; vaca: number | string | null; withExpense?: boolean }) {
    const summary = useApiData<Summary>('/api/vacation/summary', undefined, 'GET');
    const s = summary.state.status === 'ok' ? summary.state.data : null;
    return (
        <div className={`grid grid-cols-2 gap-3 lg:gap-4 ${withExpense ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
            <Stat label="남은 연차" value={days(Number(stip ?? 0))} accent sub={s ? `올해 사용 ${days(s.usedStip)} · 예정 ${days(s.plannedStip)}` : ' '} />
            <Stat label="남은 휴가" value={days(Number(vaca ?? 0))} sub="경조·포상 휴가" />
            <Stat label="이번 달 재택" value={s ? `${s.homeThisMonth} / ${s.homeLimit}회` : '-'} sub={`한 달 최대 ${s?.homeLimit ?? 2}회`} />
            {withExpense && <ExpenseStat />}
        </div>
    );
}

function ExpenseStat() {
    const [month] = useState(() => kstDate(Date.now()).slice(0, 7));
    const { state } = useApiData<{ expenses?: ExpenseItem[] }>(`/api/work/expenses?month=${month}`, undefined, 'GET');
    const mine = state.status === 'ok' ? (state.data.expenses ?? []).filter(e => e.isMine) : null;
    return (
        <Stat
            label="이번 달 내 경비"
            value={mine ? `${mine.length}건 · ${won(mine.reduce((t, e) => t + e.amount, 0))}` : '-'}
            sub={mine ? `승인 대기 ${mine.filter(e => e.status === 'pending').length}건` : ' '}
            href="/work/expense"
        />
    );
}

function Stat({ label, value, sub, accent, href }: { label: string; value: string; sub: string; accent?: boolean; href?: string }) {
    const body = (
        <>
            <p className="text-[13px] font-semibold text-muted">{label}</p>
            <p className={`mt-1.5 truncate text-[22px] font-bold tabular-nums lg:text-[26px] ${accent ? 'text-primary' : 'text-ink'}`}>{value}</p>
            <p className="mt-1.5 truncate text-xs text-faint">{sub}</p>
        </>
    );
    const cls = 'block min-w-0 rounded-(--radius-card) bg-white p-4 lg:p-5';
    return href ? (
        <Link href={href} className={`${cls} hover:ring-1 hover:ring-line-strong focus-visible:outline-2 focus-visible:outline-primary`}>
            {body}
        </Link>
    ) : (
        <div className={cls}>{body}</div>
    );
}

// ── 처리할 일 — 권한 있는 일만, 0건은 숨김 ──
export type TodoTone = 'blue' | 'violet' | 'amber' | 'red';
export type Todo = { tag: string; text: string; count: number; href: string; tone: TodoTone };
const TODO_TONE: Record<TodoTone, string> = {
    blue: 'bg-primary-soft text-primary',
    violet: 'bg-[#f1ebff] text-[#7a4be8]',
    amber: 'bg-pending-bg text-pending-fg',
    red: 'bg-rejected-bg text-rejected-fg',
};

// 업무 문서 권한자는 계약 만료 60일 이내 건수도(다른 사람은 그 API가 403이라 부르지 않음)
export function TodoCard({ items, withContracts }: { items: Todo[]; withContracts: boolean }) {
    return withContracts ? <TodoWithContracts items={items} /> : <TodoList items={items} />;
}

function TodoWithContracts({ items }: { items: Todo[] }) {
    const [today] = useState(() => kstDate(Date.now()));
    const { state } = useApiData<{ contracts?: SiteContract[] }>('/api/work/site-contracts', undefined, 'GET');
    // 계약 관리 화면과 같은 기준 — 진행 중이면서 60일 안에 끝나거나 이미 지난 계약
    const expiring = state.status === 'ok' ? (state.data.contracts ?? []).filter(c => (leftBadge(c, today)?.tone ?? 'neutral') !== 'neutral').length : 0;
    return <TodoList items={[...items, { tag: '계약', text: `계약 만료 60일 이내 ${expiring}건`, count: expiring, href: '/work/site-contracts', tone: 'red' }]} />;
}

function TodoList({ items }: { items: Todo[] }) {
    const shown = items.filter(t => t.count > 0);
    return (
        <Card title="처리할 일" className="h-full">
            {shown.length ? (
                <ul>
                    {shown.map(t => (
                        <li key={t.tag} className="border-b border-surface last:border-0">
                            <Link href={t.href} className="group flex items-center gap-2.5 py-3 text-sm focus-visible:outline-2 focus-visible:outline-primary">
                                <span className={`shrink-0 rounded-md px-2 py-[3px] text-xs font-semibold ${TODO_TONE[t.tone]}`}>{t.tag}</span>
                                <span className="min-w-0 flex-1 truncate text-ink">{t.text}</span>
                                <span className="shrink-0 text-[13px] font-semibold text-primary group-hover:underline">바로가기 →</span>
                            </Link>
                        </li>
                    ))}
                </ul>
            ) : (
                <EmptyState compact tone="done" message="지금 처리할 일이 없어요" />
            )}
        </Card>
    );
}

// ── 다가오는 내 근태(처리할 일이 없는 직원의 왼쪽 카드) ──
export function MyUpcomingCard() {
    const { state, reload } = useApiData<{ vacationList?: VacationRecord[] }>('/api/vacation/list', {});
    return (
        <Card title="다가오는 내 근태" action={<MoreLink href="/vaca">근태</MoreLink>} className="h-full">
            {state.status === 'loading' && <Skeleton className="h-24 w-full" />}
            {state.status === 'error' && <ErrorState onRetry={reload} />}
            {state.status === 'ok' &&
                (() => {
                    const list = upcomingLeaves(state.data.vacationList ?? [], todayString());
                    if (!list.length) return <EmptyState compact message="예정된 근태가 없어요" />;
                    return (
                        <ul>
                            {list.map((v, i) => (
                                <li key={v.id ?? `${v.date}-${i}`} className="flex items-center justify-between border-b border-surface py-3 text-sm last:border-0">
                                    <span>{dayLabel(v.date.slice(0, 10))}</span>
                                    <LeaveBadge type={v.type} />
                                </li>
                            ))}
                        </ul>
                    );
                })()}
        </Card>
    );
}

// ── 오늘 팀 근태 ──
export function TeamTodayCard({ cpId }: { cpId: number }) {
    const { state, reload } = useApiData<{ gtw?: GtwRecord[] }>('/api/gtw/gtwStatusAll', { date: todayString(), cpId });
    const summary = state.status === 'ok' ? summarizeTeamLeave(state.data.gtw ?? []) : null;
    return (
        <Card title={summary ? `오늘 팀 근태 · ${summary.total}명 중 ${summary.people.length}명` : '오늘 팀 근태'}>
            {state.status === 'loading' && <Skeleton className="h-32 w-full" />}
            {state.status === 'error' && <ErrorState onRetry={reload} />}
            {summary && (
                <>
                    <dl className="grid grid-cols-5 gap-1.5">
                        {LEAVE_TYPES.map(({ type, label }) => (
                            <div key={type} className="rounded-[10px] bg-surface px-3 py-2.5">
                                <dt className="text-[11px] text-muted">{label}</dt>
                                <dd className="mt-0.5 text-lg font-bold tabular-nums">{summary.counts[type]}</dd>
                            </div>
                        ))}
                    </dl>
                    {summary.people.length ? (
                        <ul className="mt-2">
                            {summary.people.map((p, i) => (
                                <li key={`${p.name}-${i}`} className="flex items-center justify-between py-2 text-sm">
                                    <span>{p.name}</span>
                                    <LeaveBadge type={p.type} />
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="mt-3 text-sm text-muted">오늘은 모두 정상 근무예요</p>
                    )}
                </>
            )}
        </Card>
    );
}

// ── 직원 현황·기념일(관리자) ──
export function StaffCard() {
    const [today] = useState(() => kstDate(Date.now()));
    const users = useApiData<{ users?: AdminUser[] }>('/api/admin/users', undefined, 'GET');
    const org = useApiData<Partial<OrgLists>>('/api/admin/org', undefined, 'GET');
    const ann = useApiData<{ users?: AnniversaryUser[] }>('/api/admin/anniversaries', undefined, 'GET');
    const states = [users.state, org.state, ann.state];
    const loading = states.some(s => s.status === 'loading');
    const failed = states.some(s => s.status === 'error');
    return (
        <Card title="직원 현황 · 기념일" action={<MoreLink href="/admin/members">직원</MoreLink>}>
            {failed ? (
                <p className="py-4 text-sm text-muted">불러오지 못했어요. 새로고침해 주세요.</p>
            ) : loading ? (
                <Skeleton className="h-40 w-full" />
            ) : (
                (() => {
                    const active = (users.state.status === 'ok' ? (users.state.data.users ?? []) : []).filter(u => u.user_status === 'approved');
                    const depts = org.state.status === 'ok' ? (org.state.data.departments ?? []) : [];
                    const deptName = new Map(depts.map(d => [d.id, d.name]));
                    // 재직 + 인원 많은 부서 3곳(부서별 인원은 재직 직원만 다시 셈)
                    const byDept = depts
                        .map(d => ({ name: d.name, n: active.filter(u => u.dept_id === d.id).length }))
                        .filter(d => d.n > 0)
                        .sort((a, b) => b.n - a.n)
                        .slice(0, 3);
                    const deptOf = new Map(active.map(u => [u.mb_no, u.dept_id ? deptName.get(u.dept_id) : undefined]));
                    const list = upcomingAnniversaries(ann.state.status === 'ok' ? (ann.state.data.users ?? []) : [], today).slice(0, 4);
                    return (
                        <>
                            <dl className="grid grid-cols-4 gap-2">
                                {[{ name: '재직', n: active.length }, ...byDept].map((d, i) => (
                                    <div key={d.name} className="min-w-0 rounded-[10px] bg-surface px-3 py-2.5">
                                        <dt className="truncate text-[11px] text-muted">{d.name}</dt>
                                        <dd className="mt-0.5 text-lg font-bold tabular-nums">
                                            {d.n}
                                            {i === 0 && '명'}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                            <p className="mt-4 text-xs font-semibold text-muted">30일 안 기념일</p>
                            {list.length ? (
                                <ul className="mt-1">
                                    {list.map(a => {
                                        const dday = Math.round((Date.parse(a.date) - Date.parse(today)) / 86400000);
                                        const dept = deptOf.get(a.mbNo);
                                        return (
                                            <li key={`${a.kind}-${a.mbNo}`} className="flex items-center gap-3 py-2">
                                                <span className="min-w-0 flex-1">
                                                    <span className="block truncate text-sm font-semibold">
                                                        {a.name}
                                                        {dept && ` · ${dept}`}
                                                    </span>
                                                    <span className="block text-xs text-faint">
                                                        {a.kind === 'birth' ? '생일' : `입사 ${a.years}주년`} · {dayLabel(a.date)}
                                                    </span>
                                                </span>
                                                <span className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${a.kind === 'birth' ? 'bg-rejected-bg text-rejected-fg' : 'bg-primary-soft text-primary'}`}>
                                                    {dday === 0 ? '오늘' : `D-${dday}`}
                                                </span>
                                            </li>
                                        );
                                    })}
                                </ul>
                            ) : (
                                <p className="py-3 text-sm text-muted">30일 안에 기념일이 없어요.</p>
                            )}
                        </>
                    );
                })()
            )}
        </Card>
    );
}

// ── 이번 주 근태(관리자) — 월~금 카드, 오늘은 파란 테두리 ──
export function WeekLeavesCard() {
    const [today] = useState(() => kstDate(Date.now()));
    const week = weekdaysOf(today);
    const { state, reload } = useApiData<{ leaves?: AdminLeave[] }>(`/api/admin/leaves?from=${week[0]}&to=${week[4]}`, undefined, 'GET');
    return (
        <Card title="이번 주 근태" action={<MoreLink href="/admin/leaves">근태 현황</MoreLink>}>
            {state.status === 'loading' && <Skeleton className="h-24 w-full" />}
            {state.status === 'error' && <ErrorState onRetry={reload} />}
            {state.status === 'ok' && (
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                    {week.map(d => {
                        const rows = (state.data.leaves ?? []).filter(l => l.date === d);
                        const isToday = d === today;
                        return (
                            <li key={d} className={`rounded-xl bg-white px-4 py-3.5 ${isToday ? 'border-2 border-primary' : 'border border-line-strong'}`}>
                                <p className={`text-[13px] font-semibold ${isToday ? 'text-primary' : 'text-ink'}`}>
                                    {dayLabel(d)}
                                    {isToday && ' · 오늘'}
                                </p>
                                {rows.length ? (
                                    <ul className="mt-2 flex flex-col gap-1.5">
                                        {rows.map(l => (
                                            <li key={l.id} className="flex items-center gap-2 text-[13px]">
                                                <span className="truncate">{l.user_name}</span>
                                                <LeaveBadge type={l.type} />
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="mt-2 text-[13px] text-faint">전원 출근</p>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </Card>
    );
}

// ── 연차 사용 현황(관리자) — 남은 연차 적은 순 표, 소진율 막대(90% 이상 주황) ──
const MAX_USAGE_ROWS = 8;
export function LeaveUsageTable() {
    const { state, reload } = useApiData<{ users?: BalanceRow[] }>('/api/admin/balances', undefined, 'GET');
    const [year] = useState(() => kstDate(Date.now()).slice(0, 4));
    return (
        <Card title={`연차 사용 현황 · ${year}년`} action={<MoreLink href="/admin/balances">연차·휴가</MoreLink>}>
            {state.status === 'loading' && <Skeleton className="h-40 w-full" />}
            {state.status === 'error' && <ErrorState onRetry={reload} />}
            {state.status === 'ok' &&
                (() => {
                    const rows = (state.data.users ?? [])
                        .filter(r => r.user_status !== 'inactive')
                        .map(r => ({ r, u: leaveUsage(r) }))
                        .sort((a, b) => a.u.left - b.u.left);
                    if (!rows.length) return <EmptyState compact message="직원이 없어요" />;
                    return (
                        <>
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[40rem] text-sm">
                                    <thead>
                                        <tr className="bg-surface text-left text-xs text-muted">
                                            <th className="rounded-l-lg px-3 py-2.5 font-medium">이름</th>
                                            <th className="px-3 py-2.5 font-medium">발생</th>
                                            <th className="px-3 py-2.5 font-medium">사용</th>
                                            <th className="px-3 py-2.5 font-medium">예정</th>
                                            <th className="px-3 py-2.5 font-medium">남은 연차</th>
                                            <th className="rounded-r-lg px-3 py-2.5 font-medium">소진율</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {rows.slice(0, MAX_USAGE_ROWS).map(({ r, u }) => {
                                            const total = u.used + u.planned + u.left;
                                            const pct = total ? Math.round(((u.used + u.planned) / total) * 100) : 0;
                                            return (
                                                <tr key={r.mb_no} className="border-b border-surface tabular-nums">
                                                    <td className="px-3 py-3 font-semibold">{r.user_name}</td>
                                                    <td className="px-3 py-3">{toDays(total)}일</td>
                                                    <td className="px-3 py-3">{toDays(u.used)}일</td>
                                                    <td className="px-3 py-3">{toDays(u.planned)}일</td>
                                                    <td className="px-3 py-3 font-semibold text-primary">{toDays(u.left)}일</td>
                                                    <td className="px-3 py-3">
                                                        <span className="flex items-center gap-2.5">
                                                            <span className="h-1.5 w-full max-w-[22rem] overflow-hidden rounded-full bg-surface" aria-hidden>
                                                                <span className={`block h-full rounded-full ${pct >= 90 ? 'bg-dusk' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
                                                            </span>
                                                            <span className="w-10 text-xs text-muted">{pct}%</span>
                                                        </span>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <p className="mt-3 text-xs text-muted">
                                전체 {rows.length}명{rows.length > MAX_USAGE_ROWS ? ` 중 ${MAX_USAGE_ROWS}명` : ''} · 남은 연차 적은 순
                            </p>
                        </>
                    );
                })()}
        </Card>
    );
}
