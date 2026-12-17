'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { EmptyState } from '@/components/ui/EmptyState';
import { apiFetch } from '@/lib/api';
import type { NotificationCategory, NotificationItem, UnreadCount } from '@/lib/notifications';
import { NotificationRow, useOpenNotification } from './NotificationRow';

const TABS: { value: NotificationCategory | ''; label: string }[] = [
    { value: '', label: '전체' },
    { value: 'leave', label: '근태' },
    { value: 'inquiry', label: '문의' },
    { value: 'pay', label: '결제' },
    { value: 'contract', label: '계약' },
];

// 상단 '알림 N' 버튼(피그마 '관리자PC_42') — 데스크톱은 오른쪽 위 패널, 모바일은 알림 화면으로 이동
// 안 읽은 수는 처음·1분마다·읽음 처리 뒤 다시 받음(실패하면 숫자 없이)
export function NotificationBell() {
    const unread = useApiData<UnreadCount>('/api/notifications/unread-count', undefined, 'GET');
    const count = unread.state.status === 'ok' ? unread.state.data.count : 0;
    const refreshCount = unread.refresh;
    const [open, setOpen] = useState(false);
    useEffect(() => {
        const timer = window.setInterval(refreshCount, 60_000);
        return () => window.clearInterval(timer);
    }, [refreshCount]);

    const name = `알림${count ? ` 안 읽음 ${count}건` : ''}`;
    const label = (
        <>
            {count > 0 && <span aria-hidden className="size-1.5 rounded-full bg-error" />}
            알림{count > 0 && <span className="tabular-nums"> {count > 99 ? '99+' : count}</span>}
        </>
    );
    const cls = `shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-2 sm:px-3.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-primary ${
        count > 0 ? 'border-primary/40 text-primary hover:bg-primary-soft' : 'border-line-strong text-ink hover:bg-surface'
    }`;

    return (
        <>
            <Link href="/notifications" aria-label={name} className={`flex lg:hidden ${cls}`}>
                {label}
            </Link>
            <div
                className="relative hidden lg:block"
                onBlur={e => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
                onKeyDown={e => e.key === 'Escape' && setOpen(false)}
            >
                <button type="button" aria-expanded={open} aria-haspopup="dialog" aria-label={name} onClick={() => setOpen(v => !v)} className={`flex ${cls}`}>
                    {label}
                </button>
                {open && <Panel onClose={() => setOpen(false)} onChanged={refreshCount} />}
            </div>
        </>
    );
}

function Panel({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
    const [tab, setTab] = useState<NotificationCategory | ''>('');
    // 탭이 바뀌면 주소가 바뀌어 다시 받음, 패널에는 최근 5건만
    const list = useApiData<{ items: NotificationItem[] }>(tab ? `/api/notifications?category=${tab}` : '/api/notifications', undefined, 'GET');
    const items = list.state.status === 'ok' ? list.state.data.items.slice(0, 5) : null;
    const openItem = useOpenNotification(() => onChanged());
    const readAll = async () => {
        await apiFetch('/api/notifications/read-all', { method: 'POST' }).catch(() => {});
        onChanged();
        list.refresh();
    };

    return (
        <div role="dialog" aria-label="알림" className="absolute top-full right-0 z-40 mt-2 w-90 overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
            <div className="flex items-center justify-between px-4 pt-4">
                <h2 className="text-[15px] font-bold">알림</h2>
                <button type="button" onClick={readAll} className="text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                    모두 읽음
                </button>
            </div>
            <div role="group" aria-label="종류" className="flex gap-1.5 px-4 pt-3 pb-3">
                {TABS.map(t => (
                    <button
                        key={t.value || 'all'}
                        type="button"
                        aria-pressed={tab === t.value}
                        onClick={() => setTab(t.value)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-primary ${
                            tab === t.value ? 'border-ink bg-ink text-white' : 'border-line-strong text-ink hover:bg-surface'
                        }`}
                    >
                        {t.label}
                    </button>
                ))}
            </div>
            <div className="max-h-[60vh] overflow-y-auto border-t border-line">
                {list.state.status === 'error' && <p className="px-4 py-6 text-center text-sm text-rejected-fg">알림을 불러오지 못했어요.</p>}
                {list.state.status === 'loading' && <p className="px-4 py-6 text-center text-sm text-muted">불러오는 중…</p>}
                {items?.length === 0 && <EmptyState compact message="새 알림이 없어요" />}
                {items?.map(n => (
                    <NotificationRow key={n.id} n={n} compact onOpen={x => (onClose(), void openItem(x))} />
                ))}
            </div>
            <div className="flex justify-end border-t border-line bg-surface px-4 py-2.5">
                <Link href="/notifications" onClick={onClose} className="text-xs font-semibold text-primary hover:underline">
                    전체 보기 →
                </Link>
            </div>
        </div>
    );
}
