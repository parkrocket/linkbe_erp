'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { CATEGORY_LABEL, timeLabel, type NotificationItem } from '@/lib/notifications';

const CATEGORY_COLOR = { inquiry: 'text-primary', leave: 'text-pending-fg', pay: 'text-approved-fg', contract: 'text-rejected-fg', system: 'text-muted', recruit: 'text-primary' } as const;

// 읽음 처리 후 이동 — 읽음 실패해도 이동은 함(다음에 다시 읽음 처리)
export function useOpenNotification(onRead?: (id: number) => void) {
    const router = useRouter();
    return async (n: NotificationItem) => {
        if (!n.read) {
            await apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
            onRead?.(n.id);
        }
        router.push(n.href);
    };
}

// 알림 한 줄(패널·알림 화면 공용) — 제목·본문은 글자 그대로(HTML 해석 안 함)
export function NotificationRow({ n, onOpen, compact }: { n: NotificationItem; onOpen: (n: NotificationItem) => void; compact?: boolean }) {
    // 화면을 그린 시각 기준(렌더 중 Date.now() 금지 — 처음 한 번만)
    const [now] = useState(() => Date.now());
    return (
        <button
            type="button"
            onClick={() => onOpen(n)}
            className={`flex w-full items-start gap-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${compact ? 'px-4 py-3' : 'px-5 py-3.5'} ${
                n.read ? 'hover:bg-surface' : 'bg-primary-soft/40 hover:bg-primary-soft/70'
            }`}
        >
            <span className="min-w-0 flex-1">
                <span className={`block text-[11px] font-semibold ${CATEGORY_COLOR[n.category]}`}>{CATEGORY_LABEL[n.category]}</span>
                <span className={`mt-0.5 block truncate text-sm ${n.read ? 'text-muted' : 'font-semibold text-ink'}`}>{n.title}</span>
                {n.body && <span className="mt-0.5 block truncate text-xs text-faint">{n.body}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-2 pt-0.5 text-[11px] text-faint tabular-nums">
                {timeLabel(n.createdAt, now)}
                <span aria-label={n.read ? undefined : '안 읽음'} className={`size-1.5 rounded-full ${n.read ? 'bg-transparent' : 'bg-primary'}`} />
            </span>
        </button>
    );
}
