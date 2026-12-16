'use client';

import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LeaveBadge } from '@/components/dashboard/LeaveBadge';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PillTabs } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, ApiError } from '@/lib/api';
import { StatCards } from '@/components/dashboard/HomeCards';
import { dayLabel } from '@/lib/adminDashboard';
import { balanceAfter, fromLocalDay, HOME_LIMIT_PER_MONTH, leaveLabel, localDay } from '@/lib/leave';
import type { User, VacationRecord } from '@/lib/types';
import { ApplyDialog } from './ApplyDialog';
import { Modal } from './Modal';

type Response = { vacationList?: VacationRecord[] };
type Tab = 'upcoming' | 'past' | 'cancelled';

const APPLIED_LABEL = new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric' });

export function LeavePage({ user, openApply }: { user: User; openApply: boolean }) {
    const router = useRouter();
    const { state, reload } = useApiData<Response>('/api/vacation/list', {});
    const [applyOpen, setApplyOpen] = useState(openApply);
    const [cancelTarget, setCancelTarget] = useState<VacationRecord | null>(null);
    const [tab, setTab] = useState<Tab>('upcoming');

    // 신청·취소 후: 목록 다시 불러오고, 남은 일수(서버의 사용자 정보)도 새로 그림
    // 숫자 카드(사용·예정·재택 횟수)도 다시 불러오게 key를 바꿈
    const [version, setVersion] = useState(0);
    const refresh = () => {
        setVersion(v => v + 1);
        reload();
        router.refresh();
    };

    const list = state.status === 'ok' ? [...(state.data.vacationList ?? [])].sort((a, b) => a.date.localeCompare(b.date)) : [];

    // 피그마 '관리자PC_02_근태' — 제목·숫자 카드·예정 근태 표·자동 규칙, 신청은 팝업
    return (
        <main className="flex w-full flex-1 flex-col gap-4 px-4 py-6 lg:gap-5 lg:px-10 lg:py-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">근태</h1>
                    <p className="mt-1.5 text-sm text-muted">연차·반차·반반차·휴가·재택을 신청하고, 예정된 근태를 취소할 수 있어요. 신청하면 회사 캘린더에 함께 등록돼요.</p>
                </div>
                <Button onClick={() => setApplyOpen(true)}>
                    <Plus aria-hidden className="size-4" />
                    근태 신청
                </Button>
            </div>

            <StatCards key={version} stip={user.user_stip ?? null} vaca={user.user_vaca ?? null} withExpense={false} />

            {/* 시안 02: 예정 N · 지난 근태 · 취소됨 */}
            <PillTabs
                label="근태 목록"
                value={tab}
                onChange={setTab}
                items={[
                    { value: 'upcoming', label: '예정', count: state.status === 'ok' ? list.length : undefined },
                    { value: 'past', label: '지난 근태' },
                    { value: 'cancelled', label: '취소됨' },
                ]}
            />
            {tab !== 'upcoming' ? (
                <HistoryCard key={`${tab}-${version}`} scope={tab} />
            ) : (
                <Card title={state.status === 'ok' ? `예정된 근태 ${list.length}` : '예정된 근태'}>
                    {state.status === 'loading' && <Skeleton className="h-32 w-full" />}
                    {state.status === 'error' && <ErrorState onRetry={reload} />}
                    {state.status === 'ok' &&
                        (list.length ? (
                            <div className="overflow-x-auto">
                                <table className="w-full min-w-[32rem] text-sm">
                                    <thead>
                                        <tr className="bg-surface text-left text-xs text-muted">
                                            <th className="rounded-l-lg px-4 py-3 font-medium">날짜</th>
                                            <th className="px-4 py-3 font-medium">종류</th>
                                            <th className="px-4 py-3 font-medium">일수</th>
                                            <th className="px-4 py-3 font-medium">사유</th>
                                            <th className="px-4 py-3 font-medium">신청일</th>
                                            <th className="rounded-r-lg px-4 py-3">
                                                <span className="sr-only">취소</span>
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {list.map(v => (
                                            <tr key={v.id ?? v.date} className="border-b border-surface last:border-0">
                                                <td className="px-4 py-4 font-medium tabular-nums">{dayLabel(localDay(v.date))}</td>
                                                <td className="px-4 py-4">
                                                    <LeaveBadge type={v.type} />
                                                </td>
                                                <td className="px-4 py-4 tabular-nums">{DAYS_OF[v.type]}</td>
                                                <td className="max-w-60 truncate px-4 py-4 text-muted">{v.reason || '—'}</td>
                                                <td className="px-4 py-4 text-muted tabular-nums">{v.va_datetime ? APPLIED_LABEL.format(new Date(v.va_datetime)) : '—'}</td>
                                                <td className="px-4 py-4 text-right">
                                                    <Button variant="secondary" className="px-4 py-2" onClick={() => setCancelTarget(v)}>
                                                        취소
                                                    </Button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <EmptyState message="예정된 근태가 없어요" />
                        ))}
                </Card>
            )}

            <Card title="자동 규칙">
                <ul className="flex flex-col gap-1.5 text-sm leading-relaxed text-muted">
                    <li>· 매달 1일, 올해 입사한 직원에게 월차 1일이 자동으로 더해져요.</li>
                    <li>· 재택은 한 달에 {HOME_LIMIT_PER_MONTH}회까지예요. 넘으면 신청할 때 바로 알려줘요.</li>
                    <li>· 주말·공휴일·지난 날짜는 신청할 수 없어요. 연차·휴가 일수가 바뀌면 누가 왜 바꿨는지 기록에 남아요.</li>
                    <li>· 반차는 0.5일, 반반차(2시간)는 0.25일이 남은 연차에서 빠져요. 지난 근태를 바꿔야 하면 관리자에게 말해 주세요.</li>
                    <li>· 반반차는 사용시 오후 4시 퇴근(오후사용)으로 제한합니다.</li>
                </ul>
            </Card>

            <ApplyDialog
                open={applyOpen}
                user={user}
                takenDates={list.map(v => fromLocalDay(localDay(v.date)))}
                onClose={() => setApplyOpen(false)}
                onApplied={refresh}
            />
            <CancelDialog
                target={cancelTarget}
                user={user}
                onClose={() => setCancelTarget(null)}
                onCanceled={refresh}
            />
        </main>
    );
}

// 지난 근태(최근 1년)·취소됨 — 탭을 열 때만 불러옴
function HistoryCard({ scope }: { scope: 'past' | 'cancelled' }) {
    const { state, reload } = useApiData<{ leaves?: VacationRecord[] }>(`/api/vacation/history?scope=${scope}`, undefined, 'GET');
    const rows = state.status === 'ok' ? (state.data.leaves ?? []) : [];
    const cancelled = scope === 'cancelled';
    return (
        <Card title={cancelled ? '취소된 근태 (최근 1년)' : '지난 근태 (최근 1년)'}>
            {state.status === 'loading' && <Skeleton className="h-32 w-full" />}
            {state.status === 'error' && <ErrorState onRetry={reload} />}
            {state.status === 'ok' &&
                (rows.length ? (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[32rem] text-sm">
                            <thead>
                                <tr className="bg-surface text-left text-xs text-muted">
                                    <th className="rounded-l-lg px-4 py-3 font-medium">날짜</th>
                                    <th className="px-4 py-3 font-medium">종류</th>
                                    <th className="px-4 py-3 font-medium">일수</th>
                                    <th className="px-4 py-3 font-medium">사유</th>
                                    <th className="rounded-r-lg px-4 py-3 font-medium">{cancelled ? '취소' : '신청일'}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map(v => (
                                    <tr key={v.id ?? v.date} className="border-b border-surface last:border-0">
                                        <td className={`px-4 py-4 font-medium tabular-nums ${cancelled ? 'text-muted line-through' : ''}`}>{dayLabel(localDay(v.date))}</td>
                                        <td className="px-4 py-4">
                                            <LeaveBadge type={v.type} />
                                        </td>
                                        <td className="px-4 py-4 tabular-nums">{DAYS_OF[v.type]}</td>
                                        <td className="max-w-60 truncate px-4 py-4 text-muted">{v.reason || '—'}</td>
                                        <td className="px-4 py-4 text-muted tabular-nums">
                                            {cancelled
                                                ? `${v.cancelled_at ? APPLIED_LABEL.format(new Date(v.cancelled_at)) : ''}${v.cancelled_by_name ? ` · 관리자 ${v.cancelled_by_name}${v.cancel_reason ? ` (${v.cancel_reason})` : ''}` : ' · 본인'}`
                                                : v.va_datetime
                                                  ? APPLIED_LABEL.format(new Date(v.va_datetime))
                                                  : '—'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <EmptyState message={cancelled ? '취소된 근태가 없어요' : '지난 근태가 없어요'} desc={cancelled ? '12월 16일 이후 취소한 근태부터 보여요.' : undefined} />
                ))}
        </Card>
    );
}

// 표의 '일수' — 재택은 차감이 없어 '—'
const DAYS_OF: Record<VacationRecord['type'], string> = { day: '1일', half: '0.5일', quarter: '0.25일', vacation: '1일', home: '—' };

type CancelProps = { target: VacationRecord | null; user: User; onClose: () => void; onCanceled: () => void };

// 취소 확인 — 되돌릴 일수를 보여주고 한 번 더 확인
function CancelDialog({ target, user, onClose, onCanceled }: CancelProps) {
    const router = useRouter();
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const restore = target && balanceAfter(user, target.type);

    async function cancel() {
        if (!target) return;
        setSubmitting(true);
        setError('');
        try {
            await apiFetch('/api/apply/applyCancel', { method: 'POST', body: { id: target.id } });
            onCanceled();
            onClose();
        } catch (e) {
            if (e instanceof ApiError && e.status === 401) {
                router.replace('/login?redirect=/vaca');
                return;
            }
            if (e instanceof ApiError && e.reason === 'Past date not allowed') setError('지난 근태는 취소할 수 없어요. 관리자에게 문의해 주세요.');
            else setError(e instanceof ApiError && e.status === 404 ? '이미 취소된 근태예요.' : '취소하지 못했어요. 잠시 후 다시 시도해 주세요.');
        } finally {
            setSubmitting(false);
        }
    }

    return (
        // 피그마 '관리자PC_02-2_근태_취소_확인' — 작은 팝업, 한 줄 요약(돌아오는 일수), [돌아가기] [근태 취소(빨강)]
        <Modal open={target !== null} title="근태를 취소할까요?" onClose={onClose} size="sm">
            {target && (
                <div className="flex flex-col gap-5">
                    <p className="text-[13px] leading-relaxed text-muted">
                        {dayLabel(localDay(target.date))} {leaveLabel(target.type)} {DAYS_OF[target.type] === '—' ? '' : DAYS_OF[target.type]} ·{' '}
                        {restore
                            ? `취소하면 남은 ${restore.label}가 ${restore.before}일 → ${restore.before + restore.days}일로 돌아오고, 회사 캘린더에서도 지워져요.`
                            : '취소하면 회사 캘린더에서도 지워져요.'}
                    </p>
                    {error && (
                        <p role="alert" className="text-sm text-rejected-fg">
                            {error}
                        </p>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                        <Button variant="secondary" onClick={onClose}>
                            돌아가기
                        </Button>
                        <Button variant="danger" onClick={cancel} disabled={submitting}>
                            {submitting ? '취소 중…' : '근태 취소'}
                        </Button>
                    </div>
                </div>
            )}
        </Modal>
    );
}
