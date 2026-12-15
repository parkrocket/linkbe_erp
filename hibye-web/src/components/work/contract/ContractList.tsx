'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Plus } from 'lucide-react';
import { Button, buttonClass } from '@/components/ui/Button';
import { EmptyState, NoResults } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { CONTRACT_STATUS_LABEL, deliveryDday, type Category, type ContractRow, type ContractStatus, vat } from '@/lib/contract';
import { kstDate } from '@/lib/schedule';
import { useCanEdit } from '@/components/ui/CanEdit';
import { formatWon } from '@/lib/shop';

type ListResponse = {
    contracts: ContractRow[];
    total: number;
    page: number;
    size: number;
    // 업체명 검색일 때만 (서버 workContractController.list)
    companyTotals: { paid: number; receivable: number } | null;
};

const STATUS_TONE: Record<ContractStatus, BadgeTone> = { active: 'info', unpaid: 'pending', paid: 'approved', hold: 'neutral', cancelled: 'rejected' };
const SELECT_CLASS =
    'rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft';
// 목록 위 요약(GET /api/work/contracts/summary) — 회사 전체 값
type Summary = { total: number; byStatus: Record<ContractStatus, number>; monthCount: number; monthTotal: number; receivable: number; noInvoice: number };
// 상태 탭 순서(시안): 전체·진행·미수 있음·완납·보류·취소
const STATUS_TABS: ContractStatus[] = ['active', 'unpaid', 'paid', 'hold', 'cancelled'];
const SIZE = 20;

type Filters = { categoryId: string; status: string; from: string; to: string; q: string };
const EMPTY: Filters = { categoryId: '', status: '', from: '', to: '', q: '' };

// 견적·계약서 목록 — 필터·업체 합계·페이지 이동
export function ContractList() {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    // draft = 입력 중, applied = 조회에 쓰는 값 (조회 버튼·Enter로 반영)
    const [draft, setDraft] = useState<Filters>(EMPTY);
    const [applied, setApplied] = useState<Filters>(EMPTY);
    const [page, setPage] = useState(1);

    const params = new URLSearchParams({ page: String(page), size: String(SIZE) });
    (Object.keys(applied) as (keyof Filters)[]).forEach(k => applied[k].trim() && params.set(k, applied[k].trim()));

    const list = useApiData<ListResponse>(`/api/work/contracts?${params}`, undefined, 'GET');
    const cats = useApiData<{ categories: Category[] }>('/api/work/doc-settings', undefined, 'GET');
    const sum = useApiData<Summary>('/api/work/contracts/summary', undefined, 'GET');
    const summary = sum.state.status === 'ok' ? sum.state.data : null;
    const data = list.state.status === 'ok' ? list.state.data : null;
    const categories = cats.state.status === 'ok' ? cats.state.data.categories : [];
    const [today] = useState(() => kstDate(Date.now())); // 화면을 연 시점의 KST 오늘
    const lastPage = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;

    const submit = (e: FormEvent) => {
        e.preventDefault();
        setApplied(draft);
        setPage(1);
    };
    const set = (key: keyof Filters, value: string) => setDraft(prev => ({ ...prev, [key]: value }));
    // 상태 탭은 누르면 바로 조회(다른 입력 칸은 조회 버튼으로)
    const pickStatus = (status: string) => {
        setDraft(prev => ({ ...prev, status }));
        setApplied(prev => ({ ...prev, status }));
        setPage(1);
    };
    // 표의 업체명 → 그 업체로 바로 조회(검색 칸에도 채움)
    const searchCompany = (q: string) => {
        setDraft(prev => ({ ...prev, q }));
        setApplied(prev => ({ ...prev, q }));
        setPage(1);
    };

    return (
        // 피그마 '관리자PC_05_견적·계약서_목록' — 제목·설명 / 상태 탭(건수) / 검색 / 숫자 카드 3장 / 표
        <main className="flex w-full flex-1 flex-col gap-4 px-4 py-6 lg:gap-5 lg:px-10 lg:py-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">견적·계약서</h1>
                    <p className="mt-1.5 text-sm text-muted">견적서와 계약서를 한곳에서 관리해요. 입금·미수·계산서 발행까지 함께 봐요.</p>
                </div>
                {canEdit && (
                <Link href="/work/contracts/new" className={buttonClass('primary')}>
                    <Plus aria-hidden className="size-4" />
                    새 계약
                </Link>
                )}
            </div>

            <div role="group" aria-label="상태" className="flex flex-wrap gap-2">
                {[{ key: '', label: '전체', n: summary?.total }, ...STATUS_TABS.map(k => ({ key: k, label: CONTRACT_STATUS_LABEL[k], n: summary?.byStatus[k] }))].map(t => (
                    <button
                        key={t.key || 'all'}
                        type="button"
                        aria-pressed={applied.status === t.key}
                        onClick={() => pickStatus(t.key)}
                        className={`rounded-full border px-3.5 py-2 text-[13px] font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-primary ${
                            applied.status === t.key ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white text-ink hover:bg-surface'
                        }`}
                    >
                        {t.label}
                        {t.n !== undefined && ` ${t.n.toLocaleString('ko-KR')}`}
                    </button>
                ))}
            </div>

            <form onSubmit={submit} className="flex flex-wrap items-center gap-2" role="search" aria-label="계약 검색">
                <select aria-label="분류" className={SELECT_CLASS} value={draft.categoryId} onChange={e => set('categoryId', e.target.value)}>
                    <option value="">전체 분류</option>
                    {categories.map(c => (
                        <option key={c.id} value={c.id}>
                            {c.name}
                        </option>
                    ))}
                </select>
                <span className="flex items-center gap-1 text-sm text-muted">
                    계약일
                    <input type="date" aria-label="계약일 시작" className={SELECT_CLASS} value={draft.from} onChange={e => set('from', e.target.value)} />~
                    <input type="date" aria-label="계약일 끝" className={SELECT_CLASS} value={draft.to} onChange={e => set('to', e.target.value)} />
                </span>
                <input
                    type="search"
                    aria-label="업체명"
                    placeholder="업체명"
                    maxLength={100}
                    className={`${SELECT_CLASS} w-48`}
                    value={draft.q}
                    onChange={e => set('q', e.target.value)}
                />
                <Button type="submit" className="bg-ink! hover:bg-ink/85!">
                    조회
                </Button>
            </form>

            {summary && (
                <div className="grid gap-3 sm:grid-cols-3 lg:gap-4">
                    <SumCard label="이번 달 계약" value={`${summary.monthCount}건 · ${formatWon(summary.monthTotal)}`} sub="계약일 기준 · 총액(VAT 포함)" />
                    <SumCard label="미수 합계" value={formatWon(summary.receivable)} accent />
                    <SumCard label="계산서 미발행" value={`${summary.noInvoice}건`} sub="미수 있는 계약 기준" />
                </div>
            )}

            {data?.companyTotals && (
                <p className="rounded-lg bg-white px-4 py-3 text-sm" aria-live="polite">
                    이 업체 입금 합계 <strong>{formatWon(data.companyTotals.paid)}</strong> · 미수 합계 <strong>{formatWon(data.companyTotals.receivable)}</strong>
                </p>
            )}

            <div className="rounded-(--radius-card) bg-white p-2 lg:p-3">
                {list.state.status === 'loading' && <Skeleton className="h-72 w-full" />}
                {list.state.status === 'error' && <ErrorState onRetry={list.reload} />}
                {/* 칸이 11개라 본문 폭(max-w-page) 안에 들어가도록 칸 여백·긴 글 칸 폭을 줄임 — 더 좁은 화면은 표 안에서만 가로로 밀림 */}
                {data &&
                    (data.contracts.length ? (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[56rem] text-left text-sm">
                                <caption className="sr-only">견적·계약서 목록</caption>
                                <thead className="text-xs text-muted [&_th]:bg-surface [&_th:first-child]:rounded-l-lg [&_th:last-child]:rounded-r-lg">
                                    <tr>
                                        {['문서번호', '분류', '업체명', '프로젝트명', '계약일', '총액(VAT 포함)', '입금', '미수', '상태', '계산서', '납품'].map(h => (
                                            <th key={h} scope="col" className="whitespace-nowrap px-1.5 py-3 first:pl-3 last:pr-3 font-medium">
                                                {h}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="[&_tr]:border-b [&_tr]:border-surface [&_tr:last-child]:border-0">
                                    {data.contracts.map(r => (
                                        <tr key={r.id} className="hover:bg-surface">
                                            <td className="whitespace-nowrap px-1.5 py-3 first:pl-3 last:pr-3.5 tabular-nums">
                                                <Link href={`/work/contracts/${r.id}`} className="font-semibold text-primary hover:underline">
                                                    {r.docNo}
                                                </Link>
                                            </td>
                                            <td className="max-w-28 truncate whitespace-nowrap px-1.5 py-3 first:pl-3 last:pr-3.5 text-xs text-muted" title={r.categoryName || undefined}>{r.categoryName || '-'}</td>
                                            <td className="max-w-40 truncate whitespace-nowrap px-1.5 py-3 first:pl-3 last:pr-3.5 font-semibold" title={`${r.companyName} — 이 업체로 검색`}>
                                                {/* 업체명을 누르면 그 업체로 검색(다른 조건은 그대로) */}
                                                <button type="button" onClick={() => searchCompany(r.companyName)} className="max-w-full truncate text-left hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                                                    {r.companyName}
                                                </button>
                                            </td>
                                            <td className="max-w-48 truncate whitespace-nowrap px-1.5 py-3 first:pl-3 last:pr-3.5" title={r.projectName}>{r.projectName}</td>
                                            <td className="whitespace-nowrap px-1.5 py-3 first:pl-3 last:pr-3.5 tabular-nums">{r.contractDate || '-'}</td>
                                            <td className="whitespace-nowrap px-1.5 py-3 first:pl-3 last:pr-3.5 text-right tabular-nums">{formatWon(r.total + vat(r.total))}</td>
                                            <td className="whitespace-nowrap px-1.5 py-3 first:pl-3 last:pr-3.5 text-right tabular-nums">{formatWon(r.paidAmount)}</td>
                                            <td className={`whitespace-nowrap px-1.5 py-3 first:pl-3 last:pr-3.5 text-right tabular-nums ${r.receivable > 0 ? 'text-rejected-fg' : ''}`}>{formatWon(r.receivable)}</td>
                                            <td className="whitespace-nowrap px-1.5 py-3 first:pl-3 last:pr-3.5">
                                                <Badge tone={STATUS_TONE[r.status]}>{CONTRACT_STATUS_LABEL[r.status]}</Badge>
                                            </td>
                                            <td className="whitespace-nowrap px-1.5 py-3 first:pl-3 last:pr-3.5 text-center">{r.invoiceIssued ? '발행' : '-'}</td>
                                            <td className="whitespace-nowrap px-1.5 py-3 first:pl-3 last:pr-3.5 tabular-nums">{deliveryDday(r, today)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        applied.q ? (
                            <NoResults query={applied.q} desc="업체명, 문서번호, 프로젝트명으로 다시 찾아보세요. 기간을 넓히면 찾을 수도 있어요." onReset={() => (setDraft(EMPTY), setApplied(EMPTY), setPage(1))} />
                        ) : (
                            <EmptyState message="조건에 맞는 계약이 없어요" />
                        )
                    ))}
            </div>

            {data && data.total > data.size && (
                <nav aria-label="페이지 이동" className="flex flex-wrap items-center justify-center gap-1 text-[13px] sm:gap-2">
                    <Button variant="ghost" className="px-3 py-1.5" disabled={page <= 1} onClick={() => setPage(1)}>
                        처음
                    </Button>
                    <Button variant="ghost" className="px-3 py-1.5" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                        이전
                    </Button>
                    <span aria-live="polite">
                        {page} / {lastPage}
                    </span>
                    <Button variant="ghost" className="px-3 py-1.5" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>
                        다음
                    </Button>
                    <Button variant="ghost" className="px-3 py-1.5" disabled={page >= lastPage} onClick={() => setPage(lastPage)}>
                        마지막
                    </Button>
                </nav>
            )}
        </main>
    );
}

function SumCard({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
    return (
        <div className="min-w-0 rounded-(--radius-card) bg-white p-4 lg:p-5">
            <p className="truncate text-[13px] font-semibold text-muted">{label}</p>
            <p className={`mt-1.5 truncate text-[22px] font-bold tabular-nums lg:text-[26px] ${accent ? 'text-primary' : ''}`}>{value}</p>
            {sub && <p className="mt-1 truncate text-xs text-faint">{sub}</p>}
        </div>
    );
}
