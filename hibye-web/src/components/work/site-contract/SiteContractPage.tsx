'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, NoResults } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { kstDate } from '@/lib/schedule';
import { daysLeft, leftBadge, SOON_DAYS, STATUS_LABEL, type SiteContract } from '@/lib/siteContract';
import { useCanEdit } from '@/components/ui/CanEdit';
import { SiteContractDialog } from './SiteContractDialog';

const FIELD_CLASS =
    'rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft';

// 주소 칸은 손으로 적는 칸이라 http(s)로 시작할 때만 링크로 (javascript: 등 차단)
const isLink = (url: string) => /^https?:\/\//i.test(url);

// 계약 관리 — 업체별 홈페이지 계약 기간 목록·팝업. 건수가 적어 한 번에 받아 화면에서 걸러 봄
export function SiteContractPage() {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const list = useApiData<{ contracts: SiteContract[] }>('/api/work/site-contracts', undefined, 'GET');
    // 탭(시안): 진행·만료 예정(진행 중이면서 60일 안·지난 것)·종료·전체
    const [view, setView] = useState<'run' | 'soon' | 'stop' | 'all'>('run');
    const [q, setQ] = useState('');
    const [dialog, setDialog] = useState<'new' | SiteContract | null>(null);

    const all = list.state.status === 'ok' ? list.state.data.contracts : null;
    const [today] = useState(() => kstDate(Date.now())); // KST 오늘 — 화면을 열 때 한 번
    const word = q.trim().toLowerCase();
    const isSoon = (c: SiteContract) => {
        const left = daysLeft(c.endDate, today);
        return c.status === 'run' && left !== null && left <= SOON_DAYS;
    };
    const inView = (c: SiteContract) => (view === 'all' ? true : view === 'soon' ? isSoon(c) : c.status === view);
    const rows = (all ?? []).filter(c => inView(c) && (!word || [c.companyName, c.code, c.siteUrl, c.memo].some(v => v.toLowerCase().includes(word))));
    const running = (all ?? []).filter(c => c.status === 'run');
    const soon = running.filter(isSoon).length;
    const tabs = [
        { key: 'run', label: `진행 ${running.length}` },
        { key: 'soon', label: `만료 예정 ${soon}` },
        { key: 'stop', label: STATUS_LABEL.stop },
        { key: 'all', label: '전체' },
    ] as const;

    return (
        // 피그마 '관리자PC_07_계약_관리' — 제목·설명(건수) / 탭·검색 / 흰 카드 표
        <main className="flex w-full flex-1 flex-col gap-4 px-4 py-6 lg:gap-5 lg:px-10 lg:py-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">계약 관리</h1>
                    <p className="mt-1.5 text-sm text-muted" aria-live="polite">
                        사이트 운영 계약 기간을 관리해요.
                        {all && ` 진행 ${running.length}건 · ${SOON_DAYS}일 안 만료(지난 것 포함) ${soon}건`}
                    </p>
                </div>
                {canEdit && (
                <Button disabled={!all} onClick={() => setDialog('new')}>
                    <Plus aria-hidden className="size-4" />
                    새 계약
                </Button>
                )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3" role="search" aria-label="계약 검색">
                <div role="group" aria-label="보기" className="flex flex-wrap gap-2">
                    {tabs.map(t => (
                        <button
                            key={t.key}
                            type="button"
                            aria-pressed={view === t.key}
                            onClick={() => setView(t.key)}
                            className={`rounded-full border px-3.5 py-2 text-[13px] font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-primary ${
                                view === t.key ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white text-ink hover:bg-surface'
                            }`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
                <input
                    type="search"
                    aria-label="업체명·코드·메모 검색"
                    placeholder="업체명·코드·메모 검색"
                    maxLength={100}
                    className={`${FIELD_CLASS} w-full sm:w-64`}
                    value={q}
                    onChange={e => setQ(e.target.value)}
                />
            </div>

            {list.state.status === 'loading' && <Skeleton className="h-72 w-full" />}
            {list.state.status === 'error' && <ErrorState onRetry={list.reload} />}

            {all && (
                <div className="rounded-(--radius-card) bg-white p-2 lg:p-3">
                    {rows.length ? (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[48rem] text-left text-sm">
                                <caption className="sr-only">계약 목록</caption>
                                <thead className="text-xs text-muted [&_th]:bg-surface [&_th:first-child]:rounded-l-lg [&_th:last-child]:rounded-r-lg">
                                    <tr>
                                        {['업체명', '코드', '사이트', '계약 기간', '남은 기간', '상태', '메모'].map(h => (
                                            <th key={h} scope="col" className="whitespace-nowrap px-4 py-3 font-medium">
                                                {h}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="[&_tr]:border-b [&_tr]:border-surface [&_tr:last-child]:border-0">
                                    {rows.map(c => {
                                        const badge = leftBadge(c, today);
                                        return (
                                            <tr key={c.id} className="hover:bg-surface">
                                                <td className="max-w-48 truncate px-4 py-3.5">
                                                    <button type="button" className="font-semibold hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => setDialog(c)}>
                                                        {c.companyName}
                                                    </button>
                                                </td>
                                                <td className="whitespace-nowrap px-4 py-3.5 text-muted">{c.code || '-'}</td>
                                                <td className="max-w-44 truncate px-4 py-3.5">
                                                    {isLink(c.siteUrl) ? (
                                                        <a href={c.siteUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                                                            {c.siteUrl.replace(/^https?:\/\//i, '')}
                                                        </a>
                                                    ) : (
                                                        c.siteUrl || '-'
                                                    )}
                                                </td>
                                                <td className="whitespace-nowrap px-4 py-3.5 tabular-nums">
                                                    {c.startDate ?? ''} ~ {c.endDate ?? ''}
                                                </td>
                                                <td className="whitespace-nowrap px-4 py-3.5">{badge ? <Badge tone={badge.tone}>{badge.text}</Badge> : '-'}</td>
                                                <td className="whitespace-nowrap px-4 py-3.5">
                                                    <Badge tone={c.status === 'run' ? 'approved' : 'neutral'}>{STATUS_LABEL[c.status]}</Badge>
                                                </td>
                                                <td className="max-w-56 truncate px-4 py-3.5 text-muted" title={c.memo}>
                                                    {c.memo}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        q.trim() ? <NoResults query={q.trim()} onReset={() => setQ('')} /> : <EmptyState message="조건에 맞는 계약이 없어요" />
                    )}
                </div>
            )}

            {dialog !== null && (
                <SiteContractDialog
                    // 대상이 바뀌면 새로 초기화
                    key={dialog === 'new' ? 'new' : dialog.id}
                    target={dialog}
                    onClose={() => setDialog(null)}
                    onChanged={list.refresh}
                />
            )}
        </main>
    );
}
