'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useCanEdit } from '@/components/ui/CanEdit';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { confirmDelete, toast } from '@/components/ui/Feedback';
import { FIELD, PillTabs, TABLE_CARD, TBODY, THEAD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { categoryLabel, NOTICE_CATEGORIES, NOTICE_STATUS_LABEL, noticeStatus, type NoticeCategory, type NoticeRow, type NoticeStatus } from '@/lib/notice';
import { PAGE_SIZE, Pager } from './Pager';
import { homepageErrorMessage } from './homepageApi';

const BASE = '/api/admin/homepage/posts/notice';
const STATUS_TONE: Record<NoticeStatus, BadgeTone> = { visible: 'approved', hidden: 'neutral', scheduled: 'info' };
const DATE = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
const DATE_TIME = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

// 공지사항 목록(피그마 '관리자PC_46') — 분류 알약·상태 거르기, 상단 고정 스위치, 체크해서 공개·비공개·삭제. 쓰기·수정은 전체 화면(46-1)
export function NoticePanel() {
    const canEdit = useCanEdit();
    const [category, setCategory] = useState<NoticeCategory | ''>('');
    const [status, setStatus] = useState<NoticeStatus | ''>('');
    const [page, setPage] = useState(1);
    const [checked, setChecked] = useState<number[]>([]);
    const [now] = useState(() => Date.now());
    const { state, reload, refresh } = useApiData<{ rows?: NoticeRow[]; total?: number; byCategory?: Partial<Record<NoticeCategory, number>> }>(
        `${BASE}?page=${page}&category=${category}&status=${status}`,
        undefined,
        'GET',
    );
    const rows = state.status === 'ok' ? (state.data.rows ?? []) : [];
    const by = state.status === 'ok' ? (state.data.byCategory ?? {}) : {};
    const all = Object.values(by).reduce((s, n) => s + (n ?? 0), 0);
    const allChecked = rows.length > 0 && rows.every(r => checked.includes(r.id));
    const toggle = (id: number) => setChecked(c => (c.includes(id) ? c.filter(x => x !== id) : [...c, id]));
    const go = (fn: () => void) => {
        fn();
        setPage(1);
        setChecked([]);
    };

    const pin = async (r: NoticeRow) => {
        try {
            await apiFetch(`${BASE}/${r.id}/pin`, { method: 'POST', body: { pinned: !r.is_pinned } });
            refresh();
        } catch (e) {
            toast(homepageErrorMessage(e));
        }
    };
    const bulk = async (action: 'show' | 'hide' | 'delete') => {
        if (action === 'delete' && !(await confirmDelete({ title: `선택한 글 ${checked.length}개를 삭제할까요?`, note: '삭제하면 되돌릴 수 없어요. 첨부파일 연결도 끊겨요.' }))) return;
        try {
            await apiFetch(`${BASE}/bulk`, { method: 'POST', body: { ids: checked, action } });
            toast(action === 'delete' ? '삭제했어요' : action === 'show' ? '공개했어요' : '비공개로 바꿨어요');
            setChecked([]);
            refresh();
        } catch (e) {
            toast(homepageErrorMessage(e));
        }
    };

    return (
        <>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <PillTabs
                    label="분류"
                    value={category}
                    onChange={v => go(() => setCategory(v))}
                    items={[{ value: '' as const, label: '전체', count: all }, ...NOTICE_CATEGORIES.map(c => ({ value: c.value, label: c.label, count: by[c.value] ?? 0 }))]}
                />
                <div className="flex items-center gap-2">
                    <select aria-label="상태" className={FIELD} value={status} onChange={e => go(() => setStatus(e.target.value as NoticeStatus | ''))}>
                        <option value="">상태: 전체</option>
                        {(Object.keys(NOTICE_STATUS_LABEL) as NoticeStatus[]).map(s => (
                            <option key={s} value={s}>
                                상태: {NOTICE_STATUS_LABEL[s]}
                            </option>
                        ))}
                    </select>
                    {canEdit && (
                        <Link href="/admin/homepage/notice/new" className="inline-flex items-center rounded-full bg-ink px-4.5 py-2.5 text-sm font-semibold text-white hover:bg-ink/85">
                            공지 쓰기
                        </Link>
                    )}
                </div>
            </div>
            <div className={TABLE_CARD}>
                {state.status === 'loading' && <Skeleton className="h-48 w-full" />}
                {state.status === 'error' && <ErrorState onRetry={reload} />}
                {state.status === 'ok' &&
                    (!rows.length ? (
                        <EmptyState message="글이 없어요" />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[44rem] text-sm">
                                <caption className="sr-only">공지사항 목록</caption>
                                <thead className={THEAD}>
                                    <tr>
                                        {canEdit && (
                                            <th scope="col" className="w-10">
                                                <input type="checkbox" aria-label="이 페이지 모두 선택" checked={allChecked} onChange={() => setChecked(allChecked ? [] : rows.map(r => r.id))} className="size-4 accent-primary" />
                                            </th>
                                        )}
                                        <th scope="col" className="w-14">
                                            번호
                                        </th>
                                        <th scope="col" className="w-20">
                                            분류
                                        </th>
                                        <th scope="col">제목</th>
                                        <th scope="col" className="w-20">
                                            상단 고정
                                        </th>
                                        <th scope="col" className="w-20">
                                            상태
                                        </th>
                                        <th scope="col" className="w-36">
                                            게시일
                                        </th>
                                        <th scope="col" className="w-14">
                                            조회
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className={TBODY}>
                                    {rows.map((r, i) => {
                                        const st = noticeStatus(r, now);
                                        return (
                                            <tr key={r.id} className="hover:bg-surface">
                                                {canEdit && (
                                                    <td>
                                                        <input type="checkbox" aria-label={`${r.title} 선택`} checked={checked.includes(r.id)} onChange={() => toggle(r.id)} className="size-4 accent-primary" />
                                                    </td>
                                                )}
                                                <td className="tabular-nums text-muted">{st === 'scheduled' ? '—' : (state.data.total ?? 0) - (page - 1) * PAGE_SIZE - i}</td>
                                                <td>{categoryLabel(r.category)}</td>
                                                <td className="max-w-0">
                                                    <Link href={`/admin/homepage/notice/${r.id}`} className="block max-w-full truncate font-medium hover:text-primary hover:underline">
                                                        {r.title}
                                                    </Link>
                                                </td>
                                                <td>
                                                    <label className={`inline-flex ${canEdit ? 'cursor-pointer' : ''}`}>
                                                        <input type="checkbox" role="switch" aria-label={`${r.title} 상단 고정`} checked={r.is_pinned === 1} disabled={!canEdit} onChange={() => pin(r)} className="peer sr-only" />
                                                        <span
                                                            aria-hidden
                                                            className="relative h-5 w-9 rounded-full bg-line-strong transition-colors peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4"
                                                        />
                                                    </label>
                                                </td>
                                                <td>
                                                    <Badge tone={STATUS_TONE[st]}>● {NOTICE_STATUS_LABEL[st]}</Badge>
                                                </td>
                                                <td className="whitespace-nowrap tabular-nums">{st === 'scheduled' ? DATE_TIME.format(new Date(r.publish_at!)) : DATE.format(new Date(r.publish_at ?? r.created_at))}</td>
                                                <td className="tabular-nums text-muted">{r.view_count || '—'}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ))}
            </div>
            {canEdit && rows.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
                    선택한 글{checked.length ? ` ${checked.length}개` : ''}
                    <Button variant="secondary" className="px-3.5 py-1.5 text-[13px]" disabled={!checked.length} onClick={() => bulk('show')}>
                        공개
                    </Button>
                    <Button variant="secondary" className="px-3.5 py-1.5 text-[13px]" disabled={!checked.length} onClick={() => bulk('hide')}>
                        비공개
                    </Button>
                    <Button variant="secondary" className="border-rejected-fg/40! px-3.5 py-1.5 text-[13px] text-rejected-fg!" disabled={!checked.length} onClick={() => bulk('delete')}>
                        삭제
                    </Button>
                </div>
            )}
            {state.status === 'ok' && <Pager page={page} total={state.data.total ?? 0} onPage={p => {
                        setPage(p);
                        setChecked([]);
                    }} />}
        </>
    );
}
