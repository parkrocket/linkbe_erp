'use client';

import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PillTabs } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { CATEGORY_LABEL, dayGroup, type NotificationCategory, type NotificationItem, type UnreadCount } from '@/lib/notifications';
import { NotificationRow, useOpenNotification } from './NotificationRow';

type Tab = NotificationCategory | '' | 'unread';
type Page = { items: NotificationItem[]; hasMore: boolean };
const CATS: NotificationCategory[] = ['inquiry', 'leave', 'pay', 'contract', 'recruit', 'system'];

const pathOf = (t: Tab, before?: number) => {
    const p = new URLSearchParams();
    if (t === 'unread') p.set('unread', '1');
    else if (t) p.set('category', t);
    if (before) p.set('before', String(before));
    return `/api/notifications${p.size ? `?${p}` : ''}`;
};

// /notifications(피그마 '관리자PC_58') — 최근 30일, 탭(전체·안 읽음·종류별, 건수는 안 읽은 수), 날짜 묶음, 더 보기
export function NotificationsPage() {
    const [tab, setTab] = useState<Tab>('');
    // 첫 20건은 탭 주소로 받고, '더 보기'로 받은 것은 따로 이어 붙임(탭을 바꾸면 비움)
    const first = useApiData<Page>(pathOf(tab), undefined, 'GET');
    const unread = useApiData<UnreadCount>('/api/notifications/unread-count', undefined, 'GET');
    const [extra, setExtra] = useState<Page | null>(null);
    const [busy, setBusy] = useState(false);
    const [moreError, setMoreError] = useState(false);
    const [now] = useState(() => Date.now());

    const base = first.state.status === 'ok' ? first.state.data : null;
    const items = base ? [...base.items, ...(extra?.items ?? [])] : null;
    const hasMore = extra ? extra.hasMore : (base?.hasMore ?? false);
    const counts = unread.state.status === 'ok' ? unread.state.data : null;

    const pick = (t: Tab) => {
        setExtra(null);
        setTab(t);
    };
    const more = async () => {
        if (!items?.length) return;
        setBusy(true);
        setMoreError(false);
        try {
            const r = await apiFetch<Page>(pathOf(tab, items[items.length - 1].id));
            setExtra({ items: [...(extra?.items ?? []), ...r.items], hasMore: r.hasMore });
        } catch {
            setMoreError(true);
        }
        setBusy(false);
    };
    const refreshAll = () => {
        setExtra(null);
        first.refresh();
        unread.refresh();
    };
    const readAll = async () => {
        setBusy(true);
        await apiFetch('/api/notifications/read-all', { method: 'POST' }).catch(() => {});
        refreshAll();
        setBusy(false);
    };
    const openItem = useOpenNotification();

    const tabs = [
        { value: '' as Tab, label: '전체' },
        { value: 'unread' as Tab, label: '안 읽음', count: counts?.count },
        ...CATS.map(c => ({ value: c as Tab, label: CATEGORY_LABEL[c], count: counts ? (counts.byCategory[c] ?? 0) : undefined })),
    ];
    // 날짜 묶음(오늘·어제·이번 주·이전) — 목록이 최신순이라 순서대로 묶임
    const groups: { label: string; list: NotificationItem[] }[] = [];
    for (const n of items ?? []) {
        const label = dayGroup(n.createdAt, now);
        if (groups[groups.length - 1]?.label !== label) groups.push({ label, list: [] });
        groups[groups.length - 1].list.push(n);
    }

    return (
        <main className="flex w-full flex-1 flex-col gap-4 px-4 py-6 lg:gap-5 lg:px-10 lg:py-8">
            <div>
                <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">알림</h1>
                <p className="mt-1.5 text-sm text-muted">최근 30일 알림이에요. 누르면 해당 화면으로 이동해요.</p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <PillTabs label="알림 종류" items={tabs} value={tab} onChange={pick} />
                <button
                    type="button"
                    disabled={busy}
                    onClick={readAll}
                    className="text-[13px] font-semibold text-primary hover:underline disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-primary"
                >
                    모두 읽음으로 표시
                </button>
            </div>
            <div className="overflow-hidden rounded-(--radius-card) bg-white">
                {first.state.status === 'error' && <ErrorState onRetry={first.reload} />}
                {first.state.status === 'loading' && <Skeleton className="h-64 w-full" />}
                {items?.length === 0 && <EmptyState message={tab === 'unread' ? '안 읽은 알림이 없어요' : '알림이 없어요'} />}
                {groups.map(g => (
                    <section key={g.label} aria-label={g.label}>
                        <h2 className="border-b border-line bg-surface px-5 py-2 text-xs font-semibold text-muted">{g.label}</h2>
                        <ul className="divide-y divide-line">
                            {g.list.map(n => (
                                <li key={n.id}>
                                    <NotificationRow n={n} onOpen={openItem} />
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
                {moreError && <p className="border-t border-line px-5 py-3 text-center text-sm text-rejected-fg">더 불러오지 못했어요. 다시 눌러 주세요.</p>}
                {hasMore && (
                    <div className="border-t border-line p-2 text-center">
                        <Button variant="ghost" disabled={busy} onClick={more}>
                            이전 알림 더 보기
                        </Button>
                    </div>
                )}
            </div>
        </main>
    );
}
