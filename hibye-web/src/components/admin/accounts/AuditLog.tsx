'use client';

import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { FIELD, TABLE_CARD, TBODY, THEAD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import type { Account } from '@/lib/accounts';
import { AUDIT_KINDS, atLabel, kindLabel, kindTone, type AuditItem } from '@/lib/audit';

const PERIODS = [
    { days: 7, label: '최근 7일' },
    { days: 30, label: '최근 30일' },
    { days: 90, label: '최근 90일' },
    { days: 365, label: '최근 1년' },
];

// 계정·권한 › 변경 기록(피그마 '관리자PC_36') — 권한·비밀번호 열람·연차·로그인 보안 기록을 한 표로. 보기만(지우기 없음)
export function AuditLog() {
    const [kind, setKind] = useState('all');
    const [actor, setActor] = useState('');
    const [days, setDays] = useState(30);
    const query = new URLSearchParams({ kind, days: String(days), ...(actor && { actor }) });
    const { state, reload } = useApiData<{ items: AuditItem[]; truncated: boolean }>(`/api/admin/audit?${query}`, undefined, 'GET');
    const people = useApiData<{ users: Account[] }>('/api/admin/permissions/users', undefined, 'GET');

    return (
        <div className="flex flex-col gap-4 lg:gap-5">
            <div className="flex flex-wrap gap-2">
                <select aria-label="종류" value={kind} onChange={e => setKind(e.target.value)} className={FIELD}>
                    <option value="all">전체 종류</option>
                    {AUDIT_KINDS.map(k => (
                        <option key={k.key} value={k.key}>
                            {k.label}
                        </option>
                    ))}
                </select>
                <select aria-label="누가" value={actor} onChange={e => setActor(e.target.value)} className={FIELD}>
                    <option value="">전체 직원</option>
                    {people.state.status === 'ok' &&
                        people.state.data.users.map(u => (
                            <option key={u.mbNo} value={u.mbNo}>
                                {u.name}
                            </option>
                        ))}
                </select>
                <select aria-label="기간" value={days} onChange={e => setDays(Number(e.target.value))} className={FIELD}>
                    {PERIODS.map(p => (
                        <option key={p.days} value={p.days}>
                            {p.label}
                        </option>
                    ))}
                </select>
            </div>
            {state.status === 'loading' && <Skeleton className="h-80 w-full" />}
            {state.status === 'error' && <ErrorState onRetry={reload} />}
            {state.status === 'ok' &&
                (state.data.items.length === 0 ? (
                    <EmptyState message="이 조건에 맞는 기록이 없어요" />
                ) : (
                    <div className={`${TABLE_CARD} overflow-x-auto`}>
                        <table className="w-full min-w-[52rem] text-sm">
                            <thead className={THEAD}>
                                <tr>
                                    <th className="w-28 text-left">일시</th>
                                    <th className="w-24 text-left">누가</th>
                                    <th className="w-32 text-left">종류</th>
                                    <th className="text-left">내용</th>
                                    <th className="w-56 text-left">접속 위치</th>
                                </tr>
                            </thead>
                            <tbody className={TBODY}>
                                {state.data.items.map(i => (
                                    <tr key={i.id}>
                                        <td className="whitespace-nowrap tabular-nums">{atLabel(i.at)}</td>
                                        <td className="whitespace-nowrap">{i.actor}</td>
                                        <td>
                                            <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${kindTone(i.kind)}`}>{kindLabel(i.kind)}</span>
                                        </td>
                                        <td className="break-words">{i.text}</td>
                                        <td className="text-muted">{i.where ?? '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ))}
            {state.status === 'ok' && state.data.truncated && <p className="text-xs text-pending-fg">최근 300건만 보여요. 종류·직원·기간을 좁혀 주세요.</p>}
            <p className="text-xs text-faint">비밀번호 열람 · 권한 변경 · 로그인 실패 반복은 최고 관리자에게 알림이 가요. 기록은 지우지 않아요. 접속 위치는 12월 15일 이후 기록부터 남아요.</p>
        </div>
    );
}
