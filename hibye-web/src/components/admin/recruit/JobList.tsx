'use client';

import { GripVertical, MoreHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { FIELD, PillTabs, TABLE_CARD, TBODY, THEAD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, ApiError } from '@/lib/api';
import { useCanEdit } from '@/components/ui/CanEdit';
import { confirmDelete } from '@/components/ui/Feedback';
import { dDay, JOB_GROUPS, JOB_STATUS_LABEL, JOB_STATUS_TONE, periodLabel, recruitErrorText, type Job, type JobStatus } from '@/lib/recruit';

const SITE = 'https://linkbe.kr';
type Tab = JobStatus | '';

// 채용공고 목록(피그마 '관리자PC_45-2') — 상태 탭·직군, 표(끌어서 순서·지원자·상태·⋯ 메뉴), 선택한 공고 마감·다시 열기·삭제
export function JobList({ today }: { today: string }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const router = useRouter();
    const { state, reload, refresh } = useApiData<{ jobs: Job[]; counts: Record<'all' | JobStatus, number> }>('/api/admin/recruit/jobs', undefined, 'GET');
    const [tab, setTab] = useState<Tab>('');
    const [group, setGroup] = useState('');
    const [checked, setChecked] = useState<number[]>([]);
    const [menu, setMenu] = useState<number | null>(null);
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
    const [busy, setBusy] = useState(false);
    // 끌어서 바꾼 순서(저장 전까지 화면에만)
    const [order, setOrder] = useState<number[] | null>(null);
    const [dragId, setDragId] = useState<number | null>(null);

    const data = state.status === 'ok' ? state.data : null;
    const byId = new Map((data?.jobs ?? []).map(j => [j.id, j]));
    const ordered = order ? order.map(id => byId.get(id)).filter((j): j is Job => Boolean(j)) : (data?.jobs ?? []);
    const shown = ordered.filter(j => (!tab || j.status === tab) && (!group || j.jobGroup === group));
    const canReorder = !tab && !group; // 거른 상태에서는 순서를 바꾸지 않음(빠진 공고 순서가 꼬이지 않게)

    const run = async (fn: () => Promise<unknown>, ok: string) => {
        setBusy(true);
        setMessage(null);
        try {
            await fn();
            setMessage({ ok: true, text: ok });
            setChecked([]);
            setOrder(null);
            refresh();
            router.refresh(); // 사이드바 배지
        } catch (e) {
            setMessage({ ok: false, text: recruitErrorText(e instanceof ApiError ? e.reason : undefined) });
        }
        setBusy(false);
    };
    const setStatus = (ids: number[], status: 'open' | 'closed') =>
        run(() => apiFetch('/api/admin/recruit/jobs/status', { method: 'POST', body: { ids, status } }), status === 'open' ? '다시 열었어요.' : '마감했어요.');
    const remove = async (ids: number[]) => {
        if (!(await confirmDelete({ title: `선택한 공고 ${ids.length}개를 삭제할까요? 되돌릴 수 없어요.` }))) return;
        void run(async () => {
            for (const id of ids) await apiFetch(`/api/admin/recruit/jobs/${id}`, { method: 'DELETE' });
        }, '삭제했어요.');
    };
    const move = (id: number, dir: -1 | 1) => {
        const ids = ordered.map(j => j.id);
        const i = ids.indexOf(id);
        const j = i + dir;
        if (j < 0 || j >= ids.length) return;
        [ids[i], ids[j]] = [ids[j], ids[i]];
        setOrder(ids);
    };
    const dropOn = (targetId: number) => {
        if (dragId === null || dragId === targetId) return;
        const ids = ordered.map(j => j.id).filter(id => id !== dragId);
        ids.splice(ids.indexOf(targetId), 0, dragId);
        setOrder(ids);
        setDragId(null);
    };

    const tabs = [
        { value: '' as Tab, label: '전체', count: data?.counts.all },
        ...(['open', 'closed', 'draft'] as JobStatus[]).map(s => ({ value: s as Tab, label: JOB_STATUS_LABEL[s], count: data?.counts[s] })),
    ];

    return (
        <div className="flex flex-col gap-4 lg:gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">채용</h1>
                    <p className="mt-1.5 text-sm text-muted">웹사이트 채용 메뉴에 올라가는 공고와 지원자를 관리해요.</p>
                </div>
                {canEdit && (
                <Link href="/admin/recruit/new" className={buttonClass('primary', 'bg-ink! hover:bg-ink/85!')}>
                    채용공고 등록
                </Link>
                )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
                <PillTabs label="상태" items={tabs} value={tab} onChange={v => (setTab(v), setChecked([]))} />
                <select aria-label="직군" className={FIELD} value={group} onChange={e => setGroup(e.target.value)}>
                    <option value="">직군: 전체</option>
                    {JOB_GROUPS.map(g => (
                        <option key={g} value={g}>
                            {g}
                        </option>
                    ))}
                </select>
            </div>

            {message && (
                <p role={message.ok ? 'status' : 'alert'} className={`rounded-lg px-3 py-2.5 text-sm ${message.ok ? 'bg-approved-bg text-approved-fg' : 'bg-rejected-bg text-rejected-fg'}`}>
                    {message.text}
                </p>
            )}

            <div className={TABLE_CARD}>
                {state.status === 'loading' && <Skeleton className="h-48 w-full" />}
                {state.status === 'error' && <ErrorState onRetry={reload} />}
                {data &&
                    (!shown.length ? (
                        <EmptyState message="공고가 없어요" />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[60rem] text-sm">
                                <caption className="sr-only">채용공고 목록</caption>
                                <thead className={THEAD}>
                                    <tr>
                                        <th scope="col" className="w-10">
                                            <input
                                                type="checkbox"
                                                aria-label="전체 선택"
                                                className="size-4 accent-primary"
                                                checked={shown.length > 0 && shown.every(j => checked.includes(j.id))}
                                                onChange={e => setChecked(e.target.checked ? shown.map(j => j.id) : [])}
                                            />
                                        </th>
                                        <th scope="col" className="w-14">
                                            <span className="sr-only">순서</span>
                                        </th>
                                        <th scope="col">공고</th>
                                        <th scope="col">모집 기간</th>
                                        <th scope="col">지원자</th>
                                        <th scope="col">상태</th>
                                        <th scope="col">게시일</th>
                                        <th scope="col">
                                            <span className="sr-only">조치</span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className={TBODY}>
                                    {shown.map((j, i) => {
                                        const left = j.periodType === 'deadline' && j.deadline ? dDay(j.deadline, today) : null;
                                        return (
                                            <tr
                                                key={j.id}
                                                draggable={canReorder}
                                                onDragStart={() => setDragId(j.id)}
                                                onDragOver={e => canReorder && e.preventDefault()}
                                                onDrop={() => dropOn(j.id)}
                                                className={`${j.status === 'closed' ? 'text-muted' : ''} ${dragId === j.id ? 'opacity-50' : ''}`}
                                            >
                                                <td>
                                                    <input
                                                        type="checkbox"
                                                        aria-label={`${j.title} 선택`}
                                                        className="size-4 accent-primary"
                                                        checked={checked.includes(j.id)}
                                                        onChange={e => setChecked(prev => (e.target.checked ? [...prev, j.id] : prev.filter(x => x !== j.id)))}
                                                    />
                                                </td>
                                                <td className="whitespace-nowrap">
                                                    {canReorder && (
                                                        <span className="inline-flex items-center gap-0.5">
                                                            <GripVertical aria-hidden className="size-4 cursor-grab text-faint" />
                                                            <button type="button" aria-label={`${j.title} 위로`} disabled={i === 0} onClick={() => move(j.id, -1)} className="rounded px-1 text-xs text-muted hover:bg-surface disabled:opacity-30">
                                                                ▲
                                                            </button>
                                                            <button
                                                                type="button"
                                                                aria-label={`${j.title} 아래로`}
                                                                disabled={i === shown.length - 1}
                                                                onClick={() => move(j.id, 1)}
                                                                className="rounded px-1 text-xs text-muted hover:bg-surface disabled:opacity-30"
                                                            >
                                                                ▼
                                                            </button>
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="max-w-0">
                                                    <Link href={`/admin/recruit/${j.id}`} className="block truncate font-semibold text-ink hover:text-primary hover:underline">
                                                        {j.title}
                                                    </Link>
                                                    <span className="block truncate text-xs text-faint">{[j.jobGroup, j.career, j.employmentType].filter(Boolean).join(' · ')}</span>
                                                </td>
                                                <td className="whitespace-nowrap tabular-nums">
                                                    {periodLabel(j)}
                                                    {left !== null && j.status === 'open' && left >= 0 && left <= 30 && (
                                                        <span className="ml-1.5 rounded bg-rejected-bg px-1.5 py-0.5 text-[11px] font-semibold text-rejected-fg">D-{left}</span>
                                                    )}
                                                </td>
                                                <td className="whitespace-nowrap tabular-nums">
                                                    {j.applicantCount ? `${j.applicantCount}명` : '—'}
                                                    {(j.reviewCount ?? 0) > 0 && <span className="ml-1.5 rounded bg-primary-soft px-1.5 py-0.5 text-[11px] font-semibold text-primary">새 {j.reviewCount}</span>}
                                                </td>
                                                <td>
                                                    <Badge tone={JOB_STATUS_TONE[j.status]}>{JOB_STATUS_LABEL[j.status]}</Badge>
                                                </td>
                                                <td className="whitespace-nowrap tabular-nums">{j.publishedAt ? j.publishedAt.replaceAll('-', '.') : '—'}</td>
                                                <td className="relative whitespace-nowrap text-right">
                                                    {j.status === 'draft' ? (
                                                        <Link href={`/admin/recruit/${j.id}`} className="text-[13px] font-semibold text-primary hover:underline">
                                                            이어서 쓰기
                                                        </Link>
                                                    ) : (
                                                        <Link href={`/admin/recruit/applicants?job=${j.id}`} className="text-[13px] font-semibold text-primary hover:underline">
                                                            지원자 보기 →
                                                        </Link>
                                                    )}
                                                    <button
                                                        type="button"
                                                        aria-label={`${j.title} 메뉴`}
                                                        aria-expanded={menu === j.id}
                                                        onClick={() => setMenu(menu === j.id ? null : j.id)}
                                                        className="ml-2 rounded-md p-1.5 text-muted hover:bg-surface focus-visible:outline-2 focus-visible:outline-primary"
                                                    >
                                                        <MoreHorizontal aria-hidden className="size-4" />
                                                    </button>
                                                    {menu === j.id && <RowMenu job={j} onClose={() => setMenu(null)} onStatus={setStatus} onRemove={remove} />}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] text-muted">선택한 공고</span>
                {canEdit && (
                <Button variant="secondary" disabled={busy || !checked.length} onClick={() => setStatus(checked, 'closed')}>
                    마감하기
                </Button>
                )}
                {canEdit && (
                <Button variant="secondary" disabled={busy || !checked.length} onClick={() => setStatus(checked, 'open')}>
                    다시 열기
                </Button>
                )}
                {canEdit && (
                <Button variant="secondary" className="border-rejected-fg/40 text-rejected-fg" disabled={busy || !checked.length} onClick={() => remove(checked)}>
                    삭제
                </Button>
                )}
                {order && (
                    <>
                        <span className="ml-auto text-[13px] text-pending-fg">순서를 바꿨어요.</span>
                        <Button variant="secondary" disabled={busy} onClick={() => setOrder(null)}>
                            되돌리기
                        </Button>
                        <Button disabled={busy} onClick={() => run(() => apiFetch('/api/admin/recruit/jobs/order', { method: 'POST', body: { ids: order } }), '순서를 저장했어요.')}>
                            순서 저장
                        </Button>
                    </>
                )}
            </div>
            <p className="rounded-(--radius-card) bg-white px-4 py-3 text-xs text-muted">
                ⠿로 끌거나 ▲▼로 순서를 바꾸면 웹사이트 채용 목록 순서도 바뀌어요(전체 탭에서). 마감일이 지나면 자동으로 마감되고, 지원자가 있는 공고는 삭제 대신 마감만 할 수 있어요.
            </p>
        </div>
    );
}

function RowMenu({ job: j, onClose, onStatus, onRemove }: { job: Job; onClose: () => void; onStatus: (ids: number[], s: 'open' | 'closed') => void; onRemove: (ids: number[]) => void }) {
    const item = 'block w-full rounded-lg px-3 py-2 text-left text-[13px] hover:bg-surface focus-visible:outline-2 focus-visible:outline-primary';
    return (
        <div role="menu" className="absolute top-full right-0 z-20 mt-1 w-48 rounded-xl border border-line bg-white p-1.5 text-ink shadow-lg" onMouseLeave={onClose}>
            <Link role="menuitem" href={`/admin/recruit/${j.id}`} className={item}>
                수정
            </Link>
            <Link role="menuitem" href={`/admin/recruit/new?from=${j.id}`} className={item}>
                복사해서 새 공고 쓰기
            </Link>
            {j.status === 'open' && (
                <a role="menuitem" href={`${SITE}/recruit/${j.id}`} target="_blank" rel="noopener noreferrer" className={item}>
                    웹사이트에서 보기 ↗
                </a>
            )}
            {j.status === 'open' ? (
                <button type="button" role="menuitem" className={item} onClick={() => (onClose(), onStatus([j.id], 'closed'))}>
                    마감하기
                </button>
            ) : j.status === 'closed' ? (
                <button type="button" role="menuitem" className={item} onClick={() => (onClose(), onStatus([j.id], 'open'))}>
                    다시 열기
                </button>
            ) : null}
            <button
                type="button"
                role="menuitem"
                disabled={(j.applicantCount ?? 0) > 0}
                className={`${item} text-rejected-fg disabled:cursor-not-allowed disabled:text-faint`}
                onClick={() => (onClose(), onRemove([j.id]))}
            >
                삭제{(j.applicantCount ?? 0) > 0 ? ' (지원자 있으면 불가)' : ''}
            </button>
        </div>
    );
}
