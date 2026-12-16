'use client';

import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Modal } from '@/components/leave/Modal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { TABLE_CARD, TBODY, THEAD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { TextField } from '@/components/ui/TextField';
import { digitsOnly, formatWon, PRODUCT_METHODS, validateProductForm, type ProductForm, type ProductRow } from '@/lib/shop';
import { NoticeLine } from './HomepageTab';
import { Pager } from './Pager';
import { deleteProduct, saveProduct, sendPayRequest, shopErrorMessage } from './homepageApi';
import { ImageField } from './ImageField';
import { useCanEdit } from '@/components/ui/CanEdit';
import { confirmDelete, toast } from '@/components/ui/Feedback';
import { RichTextEditor } from './RichTextEditor';

type Notice = { tone: 'ok' | 'error'; text: string } | null;

// 개인결제 상품 — 판매 안 함 상품도 보임(관리용)
export function ProductsPanel() {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const [page, setPage] = useState(1);
    const { state, reload, refresh } = useApiData<{
        products?: ProductRow[];
        total?: number;
    }>(`/api/admin/shop/products?page=${page}`, undefined, 'GET');
    const [editing, setEditing] = useState<number | 'new' | null>(null);
    const [notice, setNotice] = useState<Notice>(null);
    const rows = state.status === 'ok' ? (state.data.products ?? []) : [];

    return (
        <>
            <NoticeLine notice={notice} />
            <div className="flex justify-end">
                {canEdit && (
                <Button onClick={() => setEditing('new')}>+ 상품 등록</Button>
                )}
            </div>
            <div className={TABLE_CARD}>
                {state.status === 'loading' && <Skeleton className="h-48 w-full" />}
                {state.status === 'error' && <ErrorState onRetry={reload} />}
                {state.status === 'ok' &&
                    (!rows.length ? (
                        <EmptyState message="상품이 없어요" />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[36rem] text-sm">
                                <caption className="sr-only">개인결제 상품 목록</caption>
                                <thead className={THEAD}>
                                    <tr>
                                        <th scope="col">표시 이름</th>
                                        <th scope="col" className="w-36 text-right">
                                            금액
                                        </th>
                                        <th scope="col" className="w-24 text-right">
                                            결제
                                        </th>
                                        <th scope="col" className="w-28">
                                            상태
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className={TBODY}>
                                    {rows.map(r => (
                                        <tr key={r.id} className="hover:bg-surface">
                                            <td className="max-w-0">
                                                <button
                                                    type="button"
                                                    onClick={() => setEditing(r.id)}
                                                    className="block max-w-full truncate text-left font-semibold hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                                                >
                                                    {r.title}
                                                </button>
                                            </td>
                                            <td className="text-right font-semibold whitespace-nowrap tabular-nums">{formatWon(r.price)}</td>
                                            <td className="text-right tabular-nums text-muted">{r.orderCount ?? 0}건</td>
                                            <td>
                                                <Badge tone={r.isVisible ? 'approved' : 'neutral'}>● {r.isVisible ? '노출 중' : '숨김'}</Badge>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ))}
            </div>
            {state.status === 'ok' && <Pager page={page} total={state.data.total ?? 0} onPage={setPage} />}
            {editing !== null && (
                <ProductDialog
                    id={editing === 'new' ? null : editing}
                    onClose={() => setEditing(null)}
                    onDone={text => {
                        setEditing(null);
                        setNotice({ tone: 'ok', text });
                        refresh();
                    }}
                />
            )}
        </>
    );
}

function ProductDialog({ id, onClose, onDone }: { id: number | null; onClose: () => void; onDone: (text: string) => void }) {
    // 저장하지 않은 변경이 있으면 닫기 전 확인 (배경 클릭·Esc 포함)
    const [dirty, setDirty] = useState(false);
    return (
        <Modal open size="lg" title={id ? '상품 수정' : '상품 추가'} onClose={onClose} canClose={() => !dirty || window.confirm('저장하지 않은 변경이 있어요. 닫을까요?')}>
            {id === null ? <ProductEditor onDone={onDone} onDirty={() => setDirty(true)} /> : <ExistingProduct id={id} onDone={onDone} onDirty={() => setDirty(true)} />}
        </Modal>
    );
}

function ExistingProduct({ id, onDone, onDirty }: { id: number; onDone: (text: string) => void; onDirty: () => void }) {
    const { state, reload } = useApiData<{ product?: ProductRow }>(`/api/admin/shop/products/${id}`, undefined, 'GET');
    if (state.status === 'loading') return <Skeleton className="h-64 w-full" />;
    if (state.status === 'error' || !state.data.product) return <ErrorState onRetry={reload} />;
    return <ProductEditor product={state.data.product} onDone={onDone} onDirty={onDirty} />;
}

const toForm = (p?: ProductRow): ProductForm => ({
    title: p?.title ?? '',
    companyName: p?.companyName ?? '',
    price: p ? String(p.price) : '',
    deadline: p?.deadline ?? '',
    payMethods: p?.payMethods?.length ? p.payMethods : PRODUCT_METHODS.map(([k]) => k),
    bodyHtml: p?.bodyHtml ?? '',
    imageFileId: p?.imageFileId ?? null,
    isVisible: p ? p.isVisible : true,
    sortOrder: String(p?.sortOrder ?? 0),
});

function ProductEditor({ product, onDone, onDirty }: { product?: ProductRow; onDone: (text: string) => void; onDirty: () => void }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const [form, setForm] = useState<ProductForm>(() => toForm(product));
    const [errors, setErrors] = useState<ReturnType<typeof validateProductForm>>({});
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const set = <K extends keyof ProductForm>(key: K, value: ProductForm[K]) => {
        onDirty();
        setForm(prev => ({ ...prev, [key]: value }));
    };

    const save = async () => {
        const found = validateProductForm(form);
        setErrors(found);
        if (Object.keys(found).length) return;
        setSaving(true);
        setError('');
        try {
            // updatedAt은 상세에서 받은 문자열 그대로 (서버가 그 사이 수정 여부 판단)
            await saveProduct(product?.id ?? null, form, product?.updatedAt);
            toast('저장했어요');
            onDone('저장했어요.');
        } catch (e) {
            setError(shopErrorMessage(e));
            setSaving(false);
        }
    };

    const remove = async () => {
        if (!product || !(await confirmDelete({ title: `'${product.title}' 상품을 삭제할까요?` }))) return;
        try {
            await deleteProduct(product.id);
            onDone('삭제했어요.');
        } catch (e) {
            setError(shopErrorMessage(e));
        }
    };

    return (
        <div className="flex flex-col gap-4">
            {/* 12-16 피그마 '개인결제 등록·수정': 표시 이름(공개 — 가린 이름) / 업체명(관리용·비공개 — linkbe.kr 검색에만) */}
            <TextField label="표시 이름 (결제 화면에 보여요)" name="title" maxLength={200} placeholder="[한빛***] 웹사이트 제작 잔금" value={form.title} onChange={e => set('title', e.target.value)} error={errors.title} />
            <TextField label="업체명 (관리용 · 공개 안 됨)" name="companyName" maxLength={100} placeholder="(주)한빛물산" value={form.companyName} onChange={e => set('companyName', e.target.value)} />
            <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                    label="금액 (원, VAT 포함)"
                    name="price"
                    inputMode="numeric"
                    value={form.price ? Number(form.price).toLocaleString('ko-KR') : ''}
                    onChange={e => set('price', digitsOnly(e.target.value))}
                    error={errors.price}
                />
                <TextField
                    label="순서 (클수록 앞)"
                    name="sortOrder"
                    inputMode="numeric"
                    value={form.sortOrder}
                    onChange={e => set('sortOrder', digitsOnly(e.target.value))}
                    error={errors.sortOrder}
                />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
                <TextField label="결제 기한 (비우면 없음)" name="deadline" type="date" value={form.deadline} onChange={e => set('deadline', e.target.value)} />
                <fieldset className="flex flex-col gap-1.5">
                    <legend className="mb-1.5 text-sm font-medium">결제 수단</legend>
                    <div className="flex flex-wrap gap-3 pt-1">
                        {PRODUCT_METHODS.map(([k, label]) => (
                            <label key={k} className="flex items-center gap-1.5 text-sm">
                                <input
                                    type="checkbox"
                                    className="size-4 accent-primary"
                                    checked={form.payMethods.includes(k)}
                                    onChange={e => set('payMethods', e.target.checked ? [...form.payMethods, k] : form.payMethods.filter(m => m !== k))}
                                />
                                {label}
                            </label>
                        ))}
                    </div>
                </fieldset>
            </div>
            {product?.code && <ShortLink code={product.code} />}
            <ImageField label="대표 이미지" fileId={form.imageFileId} onChange={fid => set('imageFileId', fid)} />
            <RichTextEditor label="안내 문구 (결제 화면에 보여요)" value={form.bodyHtml} onChange={html => set('bodyHtml', html)} />
            <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.isVisible} onChange={e => set('isVisible', e.target.checked)} className="size-4 accent-primary" />
                개인결제 페이지에 노출 (끄면 목록에서 숨겨요 — 바로가기 주소로는 결제할 수 있어요)
            </label>
            {product && canEdit && <PayRequest id={product.id} />}
            {error && (
                <p role="alert" className="text-sm text-rejected-fg">
                    {error}
                </p>
            )}
            <div className="flex justify-end gap-2">
                {product && (
                    canEdit && (
                    <Button variant="ghost" className="mr-auto text-rejected-fg" onClick={remove}>
                        삭제
                    </Button>
                    )
                )}
                {product?.code && (
                    <a href={`https://linkbe.kr/pay/${product.code}`} target="_blank" rel="noopener" className="inline-flex items-center rounded-lg border border-line px-4 text-sm font-semibold hover:bg-surface">
                        결제 화면 미리보기
                    </a>
                )}
                {canEdit && (
                <Button disabled={saving} onClick={save}>
                    {saving ? '저장 중…' : '저장'}
                </Button>
                )}
            </div>
        </div>
    );
}

// 바로가기 주소(목록에서 숨겨도 이 주소로 결제) — 복사
function ShortLink({ code }: { code: string }) {
    const url = `https://linkbe.kr/pay/${code}`;
    return (
        <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">바로가기 주소 (직접 보낼 때)</span>
            <div className="flex gap-2">
                <input readOnly value={url} aria-label="바로가기 주소" className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm" onFocus={e => e.currentTarget.select()} />
                <Button
                    variant="secondary"
                    onClick={() =>
                        navigator.clipboard.writeText(url).then(
                            () => toast('복사했어요'),
                            () => toast('복사하지 못했어요'),
                        )
                    }
                >
                    복사
                </Button>
            </div>
        </div>
    );
}

// 결제 요청 메일(피그마 메일 11) — 고객 이메일·이름을 넣어 바로가기 링크를 보냄(입력값은 저장 안 함)
function PayRequest({ id }: { id: number }) {
    const [to, setTo] = useState('');
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState('');
    const send = async () => {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to.trim())) return setMsg('받는 사람 이메일을 확인해 주세요.');
        setBusy(true);
        setMsg('');
        try {
            await sendPayRequest(id, to.trim(), name.trim());
            toast('결제 요청 메일을 보냈어요');
            setTo('');
            setName('');
        } catch (e) {
            setMsg(shopErrorMessage(e));
        } finally {
            setBusy(false);
        }
    };
    return (
        <fieldset className="flex flex-col gap-2 rounded-xl border border-line p-4">
            <legend className="px-1 text-sm font-semibold">결제 요청 메일 보내기</legend>
            <p className="text-xs text-muted">고객에게 결제 링크·금액·기한을 메일로 보내요. 저장한 내용 기준이에요.</p>
            <div className="grid gap-2 sm:grid-cols-[1fr_10rem_auto]">
                <TextField label="받는 사람 이메일" name="payTo" type="email" maxLength={150} value={to} onChange={e => setTo(e.target.value)} />
                <TextField label="고객 이름 (선택)" name="payName" maxLength={30} value={name} onChange={e => setName(e.target.value)} />
                <Button className="self-end" variant="secondary" disabled={busy} onClick={send}>
                    {busy ? '보내는 중…' : '메일 보내기'}
                </Button>
            </div>
            {msg && (
                <p role="alert" className="text-sm text-rejected-fg">
                    {msg}
                </p>
            )}
        </fieldset>
    );
}
