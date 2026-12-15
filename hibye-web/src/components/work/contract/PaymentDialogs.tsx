'use client';

import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Modal } from '@/components/leave/Modal';
import { Button } from '@/components/ui/Button';
import { useCanEdit } from '@/components/ui/CanEdit';
import { confirmDelete, toast } from '@/components/ui/Feedback';
import { FIELD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import { formatMoneyInput, parseMoney } from '@/lib/contract';
import { kstDate } from '@/lib/schedule';

type Payment = { id: number; paidOn: string; amount: number; kind: Kind; payer: string; account: string; memo: string; createdByName: string | null };
type Kind = 'deposit' | 'middle' | 'balance' | 'etc';
type Result = { paidAmount: number; isPaidFull: boolean };
const KIND: Record<Kind, string> = { deposit: '계약금', middle: '중도금', balance: '잔금', etc: '기타' };
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

// 입금 등록(피그마 '관리자PC_05-5') — 여러 번 나눠 받은 입금을 한 줄씩. 합계가 견적의 입금액, 남은 금액이 0이면 완납
export function PaymentDialog({ contractId, due, onChanged, onClose }: { contractId: number; due: number; onChanged: (r: Result) => void; onClose: () => void }) {
    const canEdit = useCanEdit();
    const { state, reload } = useApiData<{ payments: Payment[] }>(`/api/work/contracts/${contractId}/payments`, undefined, 'GET');
    const [form, setForm] = useState(() => ({ paidOn: kstDate(Date.now()), amount: '', kind: 'deposit' as Kind, payer: '', account: '', memo: '' }));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const list = state.status === 'ok' ? state.data.payments : [];
    const paid = list.reduce((s, p) => s + p.amount, 0);
    const left = due - paid;
    const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm(f => ({ ...f, [k]: v }));

    const add = async () => {
        setBusy(true);
        setError('');
        try {
            const r = await apiFetch<Result>(`/api/work/contracts/${contractId}/payments`, { method: 'POST', body: { ...form, amount: parseMoney(form.amount) } });
            toast('입금을 등록했어요');
            onChanged(r);
            setForm(f => ({ ...f, amount: '', memo: '' }));
            reload();
        } catch (e) {
            setError(e instanceof ApiError && e.status === 400 ? '입금일·금액을 확인해 주세요.' : '등록하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        }
        setBusy(false);
    };
    const remove = async (p: Payment) => {
        if (!(await confirmDelete({ title: '이 입금 기록을 삭제할까요?', item: `${p.paidOn} · ${won(p.amount)}`, sub: [KIND[p.kind], p.payer].filter(Boolean).join(' · ') }))) return;
        try {
            const r = await apiFetch<Result>(`/api/work/contracts/${contractId}/payments/${p.id}`, { method: 'DELETE' });
            toast('삭제했어요');
            onChanged(r);
            reload();
        } catch {
            setError('삭제하지 못했어요.');
        }
    };

    return (
        <Modal open size="lg" title="입금 등록" onClose={onClose}>
            <p className="-mt-3 mb-4 text-xs text-muted">통장에 들어온 금액을 이 계약에 기록해요. 남은 금액이 0원이 되면 상태가 &apos;완납&apos;으로 바뀌어요.</p>
            <div className="grid grid-cols-3 gap-2 text-center">
                {[
                    ['계약 금액(VAT 포함)', won(due), ''],
                    ['받은 금액', won(paid), 'text-approved-fg'],
                    ['남은 금액', won(left), left > 0 ? 'text-rejected-fg' : ''],
                ].map(([l, v, tone]) => (
                    <div key={l} className="rounded-xl bg-surface px-3 py-2.5">
                        <p className="text-[11px] text-muted">{l}</p>
                        <p className={`mt-0.5 text-sm font-bold tabular-nums ${tone}`}>{v}</p>
                    </div>
                ))}
            </div>
            {canEdit && (
                <div className="mt-4 grid grid-cols-2 gap-3">
                    <label className="text-xs font-semibold">
                        입금일
                        <input type="date" value={form.paidOn} onChange={e => set('paidOn', e.target.value)} className={`${FIELD} mt-1 w-full font-normal`} />
                    </label>
                    <label className="text-xs font-semibold">
                        입금액
                        <input inputMode="numeric" placeholder={left > 0 ? formatMoneyInput(String(left)) : '0'} value={form.amount} onChange={e => set('amount', formatMoneyInput(e.target.value))} className={`${FIELD} mt-1 w-full text-right font-normal`} />
                    </label>
                    <label className="text-xs font-semibold">
                        입금자
                        <input maxLength={100} value={form.payer} onChange={e => set('payer', e.target.value)} className={`${FIELD} mt-1 w-full font-normal`} />
                    </label>
                    <label className="text-xs font-semibold">
                        입금 계좌
                        <input maxLength={100} value={form.account} onChange={e => set('account', e.target.value)} className={`${FIELD} mt-1 w-full font-normal`} />
                    </label>
                    <div className="col-span-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="구분">
                        <span className="mr-1 text-xs font-semibold">구분</span>
                        {(Object.keys(KIND) as Kind[]).map(k => (
                            <button key={k} type="button" aria-pressed={form.kind === k} onClick={() => set('kind', k)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${form.kind === k ? 'border-primary bg-primary text-white' : 'border-line bg-white'}`}>
                                {KIND[k]}
                            </button>
                        ))}
                    </div>
                    <label className="col-span-2 text-xs font-semibold">
                        메모 (선택)
                        <input maxLength={200} value={form.memo} onChange={e => set('memo', e.target.value)} placeholder="예: 세금계산서 12/01 발행" className={`${FIELD} mt-1 w-full font-normal`} />
                    </label>
                    {error && (
                        <p role="alert" className="col-span-2 text-sm text-rejected-fg">
                            {error}
                        </p>
                    )}
                    <Button className="col-span-2" disabled={busy || !parseMoney(form.amount)} onClick={add}>
                        {busy ? '등록 중…' : '입금 등록'}
                    </Button>
                </div>
            )}
            <h3 className="mt-6 mb-2 text-[13px] font-semibold">입금 기록</h3>
            {state.status === 'loading' ? (
                <Skeleton className="h-20 w-full" />
            ) : list.length === 0 ? (
                <p className="rounded-xl bg-surface px-4 py-3 text-sm text-muted">아직 입금 기록이 없어요.</p>
            ) : (
                <ul className="divide-y divide-line rounded-xl border border-line text-sm">
                    {list.map(p => (
                        <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                            <span className="w-24 tabular-nums">{p.paidOn}</span>
                            <span className="rounded bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-muted">{KIND[p.kind]}</span>
                            <span className="min-w-0 flex-1 truncate text-muted">{[p.payer, p.account, p.memo].filter(Boolean).join(' · ') || '—'}</span>
                            <span className="font-semibold tabular-nums">{won(p.amount)}</span>
                            {canEdit && (
                                <button type="button" onClick={() => remove(p)} className="text-xs text-rejected-fg hover:underline">
                                    삭제
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </Modal>
    );
}

// 개인결제로 등록(피그마 '관리자PC_05-7') — 남은 금액으로 linkbe.kr 개인결제 링크를 만들어 복사. 메일·문자 보내기는 메일 설정 뒤에
export function PayLinkDialog({ contractId, defaultTitle, amount, existingId, onCreated, onClose }: { contractId: number; defaultTitle: string; amount: number; existingId: number | null; onCreated: (id: number) => void; onClose: () => void }) {
    const [title, setTitle] = useState(defaultTitle);
    const [price, setPrice] = useState(formatMoneyInput(String(Math.max(amount, 0))));
    const [url, setUrl] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const create = async () => {
        setBusy(true);
        setError('');
        try {
            const r = await apiFetch<{ productId: number; url: string }>(`/api/work/contracts/${contractId}/pay-link`, { method: 'POST', body: { title: title.trim(), price: parseMoney(price) } });
            setUrl(r.url);
            onCreated(r.productId);
            toast(existingId ? '링크를 불러왔어요' : '개인결제 링크를 만들었어요');
        } catch (e) {
            setError(e instanceof ApiError && e.status === 403 ? '개인결제 수정 권한이 있어야 만들 수 있어요.' : e instanceof ApiError && e.status === 400 ? '제목과 금액(100원 이상)을 확인해 주세요.' : '만들지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        }
        setBusy(false);
    };
    const copy = async () => {
        if (!url) return;
        await navigator.clipboard.writeText(url).catch(() => {});
        toast('링크를 복사했어요');
    };

    return (
        <Modal open size="md" title="개인결제로 등록" onClose={onClose}>
            <p className="-mt-3 mb-4 text-xs text-muted">고객이 카드·계좌이체로 바로 낼 수 있는 링크를 만들어요. 남은 금액이 미리 들어가 있어요.</p>
            {existingId && !url && <p className="mb-3 rounded-lg bg-surface px-3 py-2 text-xs text-muted">이미 만든 링크가 있어요. 아래 버튼을 누르면 그 링크를 불러와요.</p>}
            {!existingId && (
                <div className="flex flex-col gap-3">
                    <label className="text-xs font-semibold">
                        결제 화면 제목
                        <input maxLength={100} value={title} onChange={e => setTitle(e.target.value)} className={`${FIELD} mt-1 w-full font-normal`} />
                    </label>
                    <label className="text-xs font-semibold">
                        결제 금액 (VAT 포함)
                        <input inputMode="numeric" value={price} onChange={e => setPrice(formatMoneyInput(e.target.value))} className={`${FIELD} mt-1 w-full text-right font-normal`} />
                    </label>
                </div>
            )}
            {url ? (
                <div className="mt-4 flex items-center gap-2 rounded-xl bg-surface px-3 py-2.5">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{url}</span>
                    <Button variant="secondary" className="px-3 py-1.5 text-xs" onClick={copy}>
                        복사
                    </Button>
                </div>
            ) : (
                <Button className="mt-4 w-full" disabled={busy} onClick={create}>
                    {busy ? '만드는 중…' : existingId ? '링크 불러오기' : '링크 만들기'}
                </Button>
            )}
            {error && (
                <p role="alert" className="mt-2 text-sm text-rejected-fg">
                    {error}
                </p>
            )}
            <p className="mt-3 text-xs text-faint">메일·문자로 보내기는 메일 설정이 끝나면 붙여요. 만든 링크는 &apos;개인결제 › 상품&apos;에서 고치거나 숨길 수 있어요.</p>
        </Modal>
    );
}
