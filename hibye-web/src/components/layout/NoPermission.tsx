'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button, buttonClass } from '@/components/ui/Button';
import { apiFetch } from '@/lib/api';
import { MENU_LABEL, type MenuKey } from '@/lib/perms';
import { kstDate, kstTime } from '@/lib/schedule';

// 권한 없는 메뉴에 주소로 들어왔을 때(피그마 '관리자PC_33·33-1') — 사이드바엔 원래 안 보임
// 요청은 최고 관리자에게 웹 알림 + #hibye-관리(같은 메뉴는 하루 1번), 계정·권한 화면에서 처리
export function NoPermission({ menu }: { menu: MenuKey }) {
    const groups = useApiData<{ groups: string[] }>(`/api/permissions/groups-for/${menu}`, undefined, 'GET');
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [sentAt, setSentAt] = useState<string | null>(null);
    const [error, setError] = useState('');
    const label = MENU_LABEL[menu];
    const names = groups.state.status === 'ok' ? groups.state.data.groups : [];
    const who = names.length ? `${names.join('·')} 권한이` : '권한이';

    const send = async () => {
        setBusy(true);
        setError('');
        try {
            const r = await apiFetch<{ sentAt: string }>('/api/permissions/request', { method: 'POST', body: { menu, reason } });
            setSentAt(r.sentAt);
        } catch {
            setError('요청을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        }
        setBusy(false);
    };

    return (
        <div className="flex w-full flex-1 items-center justify-center px-4 py-10">
            <section className="flex w-full max-w-md flex-col items-center gap-4 rounded-(--radius-card) bg-white p-6 text-center lg:p-8">
                <span aria-hidden className="grid size-14 place-items-center rounded-full bg-rejected-bg text-2xl font-bold text-rejected-fg">
                    !
                </span>
                <div>
                    <h1 className="text-xl font-bold tracking-tight">이 메뉴를 볼 권한이 없어요</h1>
                    <p className="mt-2 text-sm text-muted">
                        &quot;{label}&quot;은 {who} 있어야 볼 수 있어요. 필요하면 관리자에게 권한을 요청해주세요.
                    </p>
                </div>
                <label className="w-full rounded-xl bg-surface px-4 py-3 text-left">
                    <span className="block text-xs text-muted">요청 사유 (선택)</span>
                    <input
                        value={reason}
                        onChange={e => setReason(e.target.value)}
                        maxLength={200}
                        disabled={sentAt !== null}
                        placeholder="예: 이번 달 매출 확인이 필요해요"
                        className="mt-1 w-full bg-transparent text-sm outline-none placeholder:text-faint"
                    />
                </label>
                {sentAt ? (
                    <>
                        <Link href="/" className={buttonClass('secondary', 'w-full')}>
                            홈으로
                        </Link>
                        <div role="status" className="w-full rounded-xl bg-approved-bg px-4 py-3 text-approved-fg">
                            <p className="text-sm font-bold">✓ 권한 요청을 보냈어요</p>
                            <p className="mt-1 text-xs">
                                최고 관리자에게 알림이 갔어요 · {kstDate(sentAt).slice(5).replace('-', '/')} {kstTime(sentAt)}
                            </p>
                            <p className="text-xs">권한을 받으면 메뉴가 바로 열려요.</p>
                        </div>
                    </>
                ) : (
                    <div className="grid w-full grid-cols-2 gap-2">
                        <Link href="/" className={buttonClass('secondary')}>
                            홈으로
                        </Link>
                        <Button disabled={busy} onClick={send}>
                            {busy ? '보내는 중…' : '권한 요청 보내기'}
                        </Button>
                    </div>
                )}
                {error && (
                    <p role="alert" className="text-sm text-rejected-fg">
                        {error}
                    </p>
                )}
                <p className="text-xs text-faint">요청은 최고 관리자에게 알림으로 가고, 계정·권한 화면에서 바로 처리할 수 있어요.</p>
            </section>
        </div>
    );
}
