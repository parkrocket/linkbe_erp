'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Modal } from '@/components/leave/Modal';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, NoResults } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { FIELD, PillTabs, SumCard, TABLE_CARD, TBODY, THEAD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { cancelConfirmText, formatWon, isKcpCancel, ORDER_STATUS_LABEL, PAY_METHOD_LABEL, type OrderRow, type OrderStatus } from '@/lib/shop';
import { NoticeLine } from './HomepageTab';
import { useOpenParam } from './useOpenParam';
import { Pager } from './Pager';
import { useCanEdit } from '@/components/ui/CanEdit';
import { apiFetch } from '@/lib/api';
import { downloadCsv, fetchAll } from '@/lib/csv';
import { toast } from '@/components/ui/Feedback';
import { cancelOrder, orderAction, ordersPath, saveOrderMemo, shopErrorMessage } from './homepageApi';

const STATUS_TONE: Record<OrderStatus, BadgeTone> = {
    pending: 'neutral',
    awaiting_deposit: 'pending',
    paid: 'info',
    completed: 'approved',
    cancelled: 'rejected',
};
const WHEN = new Intl.DateTimeFormat('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
});
type Notice = { tone: 'ok' | 'error'; text: string } | null;

// 개인결제 결제 내역(피그마 '관리자PC_16') — 상태 탭·수단·기간·검색, 요약 카드, 흰 카드 표
export function OrdersPanel() {
    const router = useRouter();
    const [filter, setFilter] = useState({
        status: '',
        payMethod: '',
        from: '',
        to: '',
        q: '',
    });
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [opened, setOpened] = useOpenParam(); // 통합 검색의 ?open=<id>도 받음
    const [notice, setNotice] = useState<Notice>(null);
    const { state, reload, refresh } = useApiData<{
        orders?: OrderRow[];
        total?: number;
    }>(ordersPath({ ...filter, page }), undefined, 'GET');
    // 요약 카드 — 필터와 무관하게 따로 조회
    const stats = useApiData<Partial<Record<'monthCount' | 'monthAmount' | 'awaitingCount' | 'awaitingAmount' | 'monthCancelled', number>>>(
        '/api/admin/shop/stats',
        undefined,
        'GET',
    );
    const st = stats.state.status === 'ok' ? stats.state.data : null;
    const rows = state.status === 'ok' ? (state.data.orders ?? []) : [];
    const change = (patch: Partial<typeof filter>) => {
        setFilter(prev => ({ ...prev, ...patch }));
        setPage(1);
    };
    const reloadAll = () => {
        refresh();
        stats.refresh();
        router.refresh(); // 사이드 메뉴 '개인결제' 배지(서버에서 셈)
    };
    const tabs = [
        { value: '', label: '전체' },
        ...Object.entries(ORDER_STATUS_LABEL).map(([v, l]) => ({
            value: v,
            label: l,
            ...(v === 'awaiting_deposit' && st ? { count: st.awaitingCount ?? 0 } : {}),
        })),
    ];

    return (
        <>
            <NoticeLine notice={notice} />
            <PillTabs label="상태" items={tabs} value={filter.status} onChange={v => change({ status: v })} />
            <div className="flex flex-wrap items-center gap-2">
                <select aria-label="결제 수단" className={FIELD} value={filter.payMethod} onChange={e => change({ payMethod: e.target.value })}>
                    <option value="">전체 수단</option>
                    {(['card', 'bank', 'deposit'] as const).map(v => (
                        <option key={v} value={v}>
                            {PAY_METHOD_LABEL[v]}
                        </option>
                    ))}
                </select>
                <input aria-label="시작일" type="date" className={FIELD} value={filter.from} onChange={e => change({ from: e.target.value })} />
                <span className="text-muted">~</span>
                <input aria-label="종료일" type="date" className={FIELD} value={filter.to} onChange={e => change({ to: e.target.value })} />
                <form
                    className="flex gap-2"
                    role="search"
                    onSubmit={e => {
                        e.preventDefault();
                        change({ q: search.trim() });
                    }}
                >
                    <input
                        aria-label="검색"
                        placeholder="결제번호 · 상품 · 결제자"
                        maxLength={100}
                        className={`${FIELD} w-full sm:w-64`}
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                    />
                    <Button type="submit" className="bg-ink! hover:bg-ink/85!">
                        검색
                    </Button>
                </form>
                {/* 엑셀 내려받기(시안 16) — 지금 조건 그대로 전부 */}
                <Button
                    variant="secondary"
                    onClick={async () => {
                        try {
                            const rows = await fetchAll(async p => {
                                const r = await apiFetch<{ orders?: OrderRow[]; total?: number }>(ordersPath({ ...filter, page: p }).replace('size=30', 'size=100'));
                                return { items: r.orders ?? [], total: r.total ?? 0 };
                            });
                            downloadCsv('개인결제', ['결제번호', '상품', '결제자', '수단', '금액', '상태', '결제일', '입금자명'], rows.map(r => [r.orderNo, r.productTitle, r.buyerName, PAY_METHOD_LABEL[r.payMethod], r.amount, ORDER_STATUS_LABEL[r.status], r.paidAt ?? r.createdAt, r.depositName ?? '']));
                        } catch {
                            toast('내려받지 못했어요');
                        }
                    }}
                >
                    엑셀 내려받기
                </Button>
            </div>
            {st && (
                <div className="grid gap-3 sm:grid-cols-3 lg:gap-4">
                    <SumCard label="이번 달 결제" tone="primary" value={`${st.monthCount ?? 0}건 · ${formatWon(st.monthAmount ?? 0)}`} />
                    <SumCard label="입금 대기" tone="warning" value={`${st.awaitingCount ?? 0}건 · ${formatWon(st.awaitingAmount ?? 0)}`} sub="무통장입금 확인 필요" />
                    <SumCard label="이번 달 취소" value={`${st.monthCancelled ?? 0}건`} />
                </div>
            )}
            <div className={TABLE_CARD}>
                {state.status === 'loading' && <Skeleton className="h-48 w-full" />}
                {state.status === 'error' && <ErrorState onRetry={reload} />}
                {state.status === 'ok' &&
                    (!rows.length ? (
                        filter.q ? <NoResults query={filter.q} onReset={() => (setSearch(''), change({ q: '' }))} /> : <EmptyState message="결제 내역이 없어요" />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[52rem] text-sm">
                                <caption className="sr-only">결제 내역</caption>
                                <thead className={THEAD}>
                                    <tr>
                                        {['결제번호', '상품', '결제자', '수단', '금액', '상태', '결제일', ''].map((h, i) => (
                                            <th key={i} scope="col">
                                                {h || <span className="sr-only">조치</span>}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className={TBODY}>
                                    {rows.map(r => (
                                        <tr key={r.id} className="hover:bg-surface">
                                            <td className="whitespace-nowrap">
                                                <button
                                                    type="button"
                                                    onClick={() => setOpened(r.id)}
                                                    className="font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                                                >
                                                    {r.orderNo}
                                                </button>
                                            </td>
                                            <td className="max-w-64 truncate">{r.productTitle}</td>
                                            <td className="whitespace-nowrap">{r.buyerName}</td>
                                            <td className="whitespace-nowrap">{PAY_METHOD_LABEL[r.payMethod] ?? r.payMethod}</td>
                                            <td className="whitespace-nowrap font-semibold tabular-nums">{formatWon(r.amount)}</td>
                                            <td>
                                                <Badge tone={STATUS_TONE[r.status]}>{ORDER_STATUS_LABEL[r.status]}</Badge>
                                            </td>
                                            <td className="whitespace-nowrap text-xs text-muted tabular-nums">{WHEN.format(new Date(r.createdAt))}</td>
                                            <td className="text-right">
                                                {r.status === 'awaiting_deposit' && (
                                                    <Button className="px-3.5 py-2 text-[13px] whitespace-nowrap" onClick={() => setOpened(r.id)}>
                                                        입금 확인
                                                    </Button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ))}
            </div>
            {state.status === 'ok' && <Pager page={page} total={state.data.total ?? 0} onPage={setPage} />}
            <p className="text-xs text-faint">결제번호를 누르면 결제 상세·입금 확인·취소(카드·계좌이체는 KCP 취소, 무통장은 환불 계좌 기록)를 할 수 있어요.</p>
            {opened !== null && <OrderDialog id={opened} onClose={() => setOpened(null)} onChanged={reloadAll} onNotice={setNotice} />}
        </>
    );
}

function OrderDialog({ id, onClose, onChanged, onNotice }: { id: number; onClose: () => void; onChanged: () => void; onNotice: (n: Notice) => void }) {
    const { state, reload, refresh } = useApiData<{ order?: OrderRow }>(`/api/admin/shop/orders/${id}`, undefined, 'GET');
    const order = state.status === 'ok' ? state.data.order : undefined;
    return (
        <Modal open size="lg" title={order ? `결제 상세 ${order.orderNo}` : '결제 상세'} onClose={onClose}>
            {state.status === 'loading' && <Skeleton className="h-48 w-full" />}
            {state.status === 'error' && <ErrorState onRetry={reload} />}
            {order && (
                <OrderDetail
                    key={`${order.id}-${order.status}`}
                    order={order}
                    onChanged={() => {
                        refresh();
                        onChanged();
                    }}
                    onStale={() => {
                        // 취소 완료 또는 그사이 상태가 바뀜 → 목록 새로고침 후 닫기
                        onChanged();
                        onClose();
                    }}
                    onNotice={onNotice}
                />
            )}
        </Modal>
    );
}

function OrderDetail({ order, onChanged, onStale, onNotice }: { order: OrderRow; onChanged: () => void; onStale: () => void; onNotice: (n: Notice) => void }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const [memo, setMemo] = useState(order.adminMemo ?? '');
    const [reason, setReason] = useState('');
    const [cancelling, setCancelling] = useState(false);
    const [kcpDone, setKcpDone] = useState(false);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<Notice>(null);

    // 조치 공통: 실패 시 문구, 'Order changed'면 목록 새로고침 후 닫기
    const run = async (fn: () => Promise<unknown>, okText: string, after?: () => void) => {
        setBusy(true);
        setNotice(null);
        try {
            await fn();
            setNotice({ tone: 'ok', text: okText });
            after?.();
        } catch (e) {
            const text = shopErrorMessage(e);
            setNotice({ tone: 'error', text });
            if (text.startsWith('그사이')) {
                onNotice({ tone: 'error', text });
                onStale();
            }
        } finally {
            setBusy(false);
        }
    };

    const doCancel = () => {
        const text = reason.trim();
        if (!text || text.length > 200)
            return setNotice({
                tone: 'error',
                text: '취소 사유를 1~200자로 입력해 주세요.',
            });
        const skipKcp = kcpDone && isKcpCancel(order.payMethod, order.legacy);
        const confirmText = skipKcp ? '정말 취소할까요? KCP는 다시 부르지 않고 이 주문 상태만 취소로 바꿔요.' : cancelConfirmText(order.payMethod, order.legacy);
        if (!window.confirm(confirmText)) return;
        run(async () => {
            const r = await cancelOrder(order.id, text, skipKcp);
            onNotice({
                tone: 'ok',
                text: r.refundManually ? '취소했어요. 계좌로 직접 환불해 주세요.' : '취소했어요.',
            });
            onStale();
        }, '취소했어요.');
    };

    // KCP 결제(카드·계좌이체)는 결제 완료 후에만, 무통장·예전 가상계좌는 입금 대기에서도 취소 가능
    const paid = order.status === 'paid' || order.status === 'completed';
    const canCancel = isKcpCancel(order.payMethod, order.legacy) ? paid : paid || order.status === 'awaiting_deposit';

    const rows: [string, React.ReactNode][] = [
        ['상품', order.productTitle],
        ['금액', formatWon(order.amount)],
        ['수단', PAY_METHOD_LABEL[order.payMethod] ?? order.payMethod],
        ['구분', order.legacy ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">예전 사이트 주문</span> : null],
        ['상태', ORDER_STATUS_LABEL[order.status]],
        ['주문일', new Date(order.createdAt).toLocaleString('ko-KR')],
        ['주문자', order.buyerName],
        ['연락처', order.buyerPhone],
        ['이메일', order.buyerEmail],
        ['KCP 거래번호', order.kcpTno],
        ['가상계좌', order.vbankAccount ? `${order.vbankBank ?? ''} ${order.vbankAccount} (${order.vbankHolder ?? ''})` : null],
        ['입금자명', order.depositName],
        ['요청사항', order.buyerMemo],
    ];

    return (
        <div className="flex flex-col gap-4">
            <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1.5 rounded-lg bg-surface p-3 text-sm">
                {rows.map(([k, v]) => (
                    <div key={k} className="contents">
                        <dt className="text-muted">{k}</dt>
                        <dd className="whitespace-pre-wrap break-words">{v || '-'}</dd>
                    </div>
                ))}
            </dl>
            {order.history && (
                <div>
                    <p className="mb-1 text-sm font-medium">변경 기록</p>
                    <p className="whitespace-pre-wrap break-words rounded-lg border border-line p-3 text-xs text-muted">{order.history}</p>
                </div>
            )}
            <div className="flex flex-col gap-2">
                <label className="flex flex-col gap-1 text-sm font-medium">
                    관리자 메모 (고객에게 보이지 않음)
                    <textarea rows={3} maxLength={1000} value={memo} onChange={e => setMemo(e.target.value)} className={`${FIELD} font-normal`} />
                </label>
                {canEdit && (
                <Button variant="secondary" className="self-end" disabled={busy} onClick={() => run(() => saveOrderMemo(order.id, memo), '메모를 저장했어요.')}>
                    메모 저장
                </Button>
                )}
            </div>
            <NoticeLine notice={notice} />
            <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
                {order.status === 'awaiting_deposit' && (
                    canEdit && (
                    <Button disabled={busy} onClick={() => run(() => orderAction(order.id, 'confirm-deposit'), '입금을 확인했어요.', onChanged)}>
                        입금 확인
                    </Button>
                    )
                )}
                {order.status === 'paid' && (
                    canEdit && (
                    <Button disabled={busy} onClick={() => run(() => orderAction(order.id, 'complete'), '완료 처리했어요.', onChanged)}>
                        완료 처리
                    </Button>
                    )
                )}
                {canCancel && (
                    canEdit && (
                    <Button variant="ghost" className="text-rejected-fg" disabled={busy} onClick={() => setCancelling(v => !v)}>
                        취소
                    </Button>
                    )
                )}
            </div>
            {cancelling && canCancel && (
                <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
                    <label className="flex flex-col gap-1 text-sm font-medium">
                        취소 사유 (필수, 200자까지)
                        <input maxLength={200} value={reason} onChange={e => setReason(e.target.value)} className={`${FIELD} font-normal`} />
                    </label>
                    {isKcpCancel(order.payMethod, order.legacy) && (
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={kcpDone} onChange={e => setKcpDone(e.target.checked)} />
                            KCP 상점관리자에서 이미 취소했어요 (상태만 바꿈)
                        </label>
                    )}
                    {canEdit && (
                    <Button variant="ghost" className="self-end text-rejected-fg" disabled={busy} onClick={doCancel}>
                        주문 취소하기
                    </Button>
                    )}
                </div>
            )}
        </div>
    );
}
