'use client';

import { useState, type FormEvent } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { FIELD, TBODY, THEAD } from '@/components/ui/ListParts';
import { adminErrorMessage } from '@/lib/authMessages';
import { useCanEdit } from '@/components/ui/CanEdit';
import { confirmDelete } from '@/components/ui/Feedback';
import { blockIp, unblockIp, type BlockedIp } from './adminApi';

// hibye.kr 접속 차단 IP — 목록·직접 추가·해제 (linkbe.kr은 막지 않음)
export function BlockedIpsPanel() {
    const { state, reload } = useApiData<{ items: BlockedIp[]; myIp: string }>('/api/admin/blocked-ips', undefined, 'GET');
    const [ip, setIp] = useState('');
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·해제 비활성
    const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

    const act = async (action: () => Promise<unknown>, done: string) => {
        setBusy(true);
        setNotice(null);
        try {
            await action();
            setNotice({ tone: 'ok', text: done });
            reload();
            return true;
        } catch (e) {
            setNotice({ tone: 'error', text: adminErrorMessage(e) });
            return false;
        } finally {
            setBusy(false);
        }
    };

    const add = async (e: FormEvent) => {
        e.preventDefault();
        const v = ip.trim();
        if (!v) return;
        if (await act(() => blockIp(v, reason.trim()), `IP ${v}을(를) 차단했어요.`)) {
            setIp('');
            setReason('');
        }
    };

    const remove = async (row: BlockedIp) => {
        if (!(await confirmDelete({ title: `IP ${row.ip} 차단을 해제할까요?`, okLabel: '해제' }))) return;
        void act(() => unblockIp(row.id), `IP ${row.ip} 차단을 해제했어요.`);
    };

    // 시안 '관리자PC_35-1_사이트_설정_보안' 왼쪽 카드 — 로그인 보호(자동 차단·해외 IP·새 기기 알림)는 새 기능 단계에서
    const items = state.status === 'ok' ? state.data.items : [];
    return (
        <section className="rounded-(--radius-card) bg-white p-5 lg:p-6">
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-[17px] font-bold">차단 IP</h2>
                {state.status === 'ok' && <span className="text-[13px] text-muted tabular-nums">{items.length}개</span>}
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
                여기 등록된 IP에서는 hibye.kr 화면과 로그인을 쓸 수 없어요(linkbe.kr은 그대로). 회사 사무실 IP와 지금 내 IP
                {state.status === 'ok' && state.data.myIp ? ` (${state.data.myIp})` : ''}는 막을 수 없고, 직원 목록의 차단 아이콘으로도 추가돼요. 반영까지 최대 30초 걸려요.
            </p>
            <form onSubmit={add} className="mt-4 grid gap-2 sm:grid-cols-[14rem_1fr_auto]">
                <input
                    aria-label="IP 주소"
                    name="block-ip"
                    className={FIELD}
                    value={ip}
                    onChange={e => setIp(e.target.value)}
                    maxLength={45}
                    placeholder="IP (예: 203.0.113.10)"
                    autoComplete="off"
                    spellCheck={false}
                />
                <input
                    aria-label="사유 (선택)"
                    name="block-reason"
                    className={FIELD}
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                    maxLength={200}
                    placeholder="사유 (예: 스팸 문의 반복)"
                />
                <Button type="submit" disabled={busy || !canEdit || !ip.trim()}>
                    차단 추가
                </Button>
            </form>

            {notice && (
                <p
                    role={notice.tone === 'error' ? 'alert' : 'status'}
                    className={`mt-3 rounded-lg px-3 py-2.5 text-sm ${notice.tone === 'error' ? 'bg-rejected-bg text-rejected-fg' : 'bg-approved-bg text-approved-fg'}`}
                >
                    {notice.text}
                </p>
            )}

            <div className="mt-4">
                {state.status === 'loading' && <Skeleton className="h-40 w-full" />}
                {state.status === 'error' && <ErrorState onRetry={reload} />}
                {state.status === 'ok' &&
                    (items.length === 0 ? (
                        <EmptyState message="차단된 IP가 없어요" />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[40rem] text-sm">
                                <caption className="sr-only">차단 IP 목록</caption>
                                <thead className={THEAD}>
                                    <tr>
                                        <th scope="col">IP</th>
                                        <th scope="col">사유</th>
                                        <th scope="col">등록</th>
                                        <th scope="col">
                                            <span className="sr-only">해제</span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className={TBODY}>
                                    {items.map(row => (
                                        <tr key={row.id}>
                                            <td className="whitespace-nowrap">
                                                <span className="font-semibold tabular-nums">{row.ip}</span>
                                                {row.targetName && <span className="ml-2 text-xs text-muted">{row.targetName}님 접속 IP</span>}
                                            </td>
                                            <td className="text-muted">{row.reason || '-'}</td>
                                            <td className="whitespace-nowrap text-muted tabular-nums">
                                                {row.createdAt} · {row.creatorName}
                                                {/* 로그인 보호 자동 차단은 만료 시각까지 */}
                                                {row.expiresAt && <span className="ml-1.5 rounded bg-pending-bg px-1.5 py-0.5 text-[11px] font-semibold text-pending-fg">~{row.expiresAt}까지</span>}
                                            </td>
                                            <td className="text-right">
                                                <Button variant="secondary" className="px-3.5 py-1.5 text-[13px]" disabled={busy || !canEdit} onClick={() => remove(row)}>
                                                    해제
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ))}
            </div>
        </section>
    );
}
