'use client';

import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { kstDate } from '@/lib/schedule';
import { formatWon } from '@/lib/shop';
import { EXPENSE_CATEGORY_LABEL, EXPENSE_STATUS_LABEL, shiftMonth, type ExpenseCategory, type ExpenseForm, type ExpenseItem, type ExpenseStatus } from '@/lib/work';
import { ExpenseDialog } from './ExpenseDialog';
import { StatusBadge } from './StatusBadge';

type Summary = { count: number; total: number; byCategory: Partial<Record<ExpenseCategory, number>> };
type ListResponse = { month: string; expenses: ExpenseItem[]; summary: Summary };

const SELECT_CLASS =
    'rounded-full border border-line-strong bg-white px-4 py-2 text-sm focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft';

// 경비 화면 — 월별 목록·요약·상태 필터, 행을 누르면 상세 팝업, 기안 버튼
export function ExpensePage({ canApprove }: { canApprove: boolean }) {
    const [ym, setYm] = useState(() => kstDate(Date.now()).slice(0, 7));
    const [status, setStatus] = useState<ExpenseStatus | ''>('');
    // 팝업: 'new' = 기안, 숫자 = 상세. copy = 상세에서 '복사'로 연 기안의 처음 값
    const [open, setOpen] = useState<'new' | number | null>(null);
    const [copy, setCopy] = useState<ExpenseForm | null>(null);
    const openDialog = (target: 'new' | number | null, from: ExpenseForm | null = null) => {
        setCopy(from);
        setOpen(target);
    };

    const list = useApiData<ListResponse>(`/api/work/expenses?month=${ym}${status ? `&status=${status}` : ''}`, undefined, 'GET');
    const data = list.state.status === 'ok' ? list.state.data : null;
    const categories = data ? (Object.entries(data.summary.byCategory) as [ExpenseCategory, number][]).filter(([, sum]) => sum > 0) : [];

    // 피그마 '관리자PC_04_경비' — 제목·설명 / 달 이동·상태 / 합계·분류별 숫자 카드 / 표, 기안·상세는 오른쪽 패널
    return (
        <main className="flex w-full flex-1 flex-col gap-4 px-4 py-6 lg:gap-5 lg:px-10 lg:py-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">경비</h1>
                    <p className="mt-1.5 text-sm text-muted">
                        경비를 기안하고 상태를 확인해요. 대기 → 승인 → 승인완료 → 입금완료 순서로 바뀌어요.
                        {!canApprove && ' 내 경비만 보여요.'}
                    </p>
                </div>
                <Button onClick={() => openDialog('new')}>
                    <Plus aria-hidden className="size-4" />
                    경비 기안
                </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                    <IconButton label="이전 달" onClick={() => setYm(shiftMonth(ym, -1))}>
                        <ChevronLeft className="size-4" strokeWidth={2.5} />
                    </IconButton>
                    <span className="px-1 text-xl font-bold tabular-nums">
                        {ym.slice(0, 4)}년 {Number(ym.slice(5))}월
                    </span>
                    <IconButton label="다음 달" onClick={() => setYm(shiftMonth(ym, 1))}>
                        <ChevronRight className="size-4" strokeWidth={2.5} />
                    </IconButton>
                </div>
                <select aria-label="상태" className={SELECT_CLASS} value={status} onChange={e => setStatus(e.target.value as ExpenseStatus | '')}>
                    <option value="">전체 상태</option>
                    {(Object.keys(EXPENSE_STATUS_LABEL) as ExpenseStatus[]).map(s => (
                        <option key={s} value={s}>
                            {EXPENSE_STATUS_LABEL[s]}
                        </option>
                    ))}
                </select>
            </div>

            {data && (
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" aria-live="polite">
                    <SumCard label={`합계 (${data.summary.count}건)`} value={formatWon(data.summary.total)} />
                    {categories.map(([c, sum]) => (
                        <SumCard key={c} label={EXPENSE_CATEGORY_LABEL[c]} value={formatWon(sum)} />
                    ))}
                </div>
            )}

            <div>
                {list.state.status === 'loading' && <Skeleton className="h-72 w-full" />}
                {list.state.status === 'error' && <ErrorState onRetry={list.reload} />}
                {data &&
                    (data.expenses.length ? (
                        <ExpenseTable rows={data.expenses} canApprove={canApprove} onPick={id => openDialog(id)} />
                    ) : (
                        <EmptyState message="이 달에는 경비가 없어요" />
                    ))}
            </div>

            {open !== null && (
                <ExpenseDialog
                    key={`${open}${copy ? '-copy' : ''}`}
                    target={open}
                    canApprove={canApprove}
                    copyFrom={copy ?? undefined}
                    onClose={() => openDialog(null)}
                    onChanged={list.refresh}
                    onCopy={form => openDialog('new', form)}
                />
            )}
        </main>
    );
}

function ExpenseTable({ rows, canApprove, onPick }: { rows: ExpenseItem[]; canApprove: boolean; onPick: (id: number) => void }) {
    return (
        <div className="overflow-x-auto rounded-(--radius-card) bg-white p-2 lg:p-3">
            <table className="w-full min-w-[40rem] text-sm">
                <thead>
                    <tr className="bg-surface text-left text-xs text-muted">
                        <th className="rounded-l-lg px-4 py-3 font-medium">날짜</th>
                        <th className="px-4 py-3 font-medium">분류</th>
                        <th className="px-4 py-3 font-medium">제목</th>
                        {canApprove && <th className="px-4 py-3 font-medium">기안자</th>}
                        <th className="px-4 py-3 text-right font-medium">금액</th>
                        <th className="rounded-r-lg px-4 py-3 font-medium">상태</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map(r => (
                        // 줄 전체를 누르면 상세(제목 버튼이 키보드·화면 낭독기 진입점)
                        <tr key={r.id} onClick={() => onPick(r.id)} className="cursor-pointer border-b border-surface last:border-0 hover:bg-primary-soft/40">
                            <td className="px-4 py-3.5 tabular-nums">{r.spentOn.slice(5).replace('-', '/')}</td>
                            <td className="px-4 py-3.5 text-muted">{EXPENSE_CATEGORY_LABEL[r.category]}</td>
                            <td className="max-w-0 px-4 py-3.5">
                                <button type="button" onClick={() => onPick(r.id)} className="block w-full truncate text-left font-medium focus-visible:outline-2 focus-visible:outline-primary">
                                    {r.title}
                                </button>
                            </td>
                            {canApprove && <td className="px-4 py-3.5 text-muted">{r.writerName}</td>}
                            <td className="px-4 py-3.5 text-right font-semibold tabular-nums">{formatWon(r.amount)}</td>
                            <td className="px-4 py-3.5">
                                <StatusBadge status={r.status} />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function SumCard({ label, value }: { label: string; value: string }) {
    return (
        <div className="min-w-0 rounded-(--radius-card) bg-white p-4 lg:p-5">
            <p className="truncate text-[13px] font-semibold text-muted">{label}</p>
            <p className="mt-1.5 truncate text-[22px] font-bold tabular-nums lg:text-[26px]">{value}</p>
        </div>
    );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            aria-label={label}
            onClick={onClick}
            className="rounded-md p-1.5 text-muted hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-primary"
        >
            {children}
        </button>
    );
}
