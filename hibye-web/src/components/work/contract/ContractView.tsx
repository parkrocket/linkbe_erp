'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, ApiError } from '@/lib/api';
import { CONTRACT_STATUS_LABEL, contractStatus, receivable, renderItemTable, vat, type ContractDetail, type ContractStatus } from '@/lib/contract';
import { formatWon } from '@/lib/shop';
import { ContractForm } from './ContractForm';

const STATUS_TONE: Record<ContractStatus, BadgeTone> = { active: 'info', unpaid: 'pending', paid: 'approved', hold: 'neutral', cancelled: 'rejected' };

// 계약 상세 — 보기 ↔ 수정 전환, 견적서·계약서 보기, 삭제
export function ContractView({ id }: { id: string }) {
    const router = useRouter();
    const [detail, setDetail] = useState<ContractDetail | null>(null);
    const [loadState, setLoadState] = useState<'loading' | 'ok' | 'notFound' | 'error'>('loading');
    const [editing, setEditing] = useState(false);
    // 새로 불러올 때 폼을 새 값으로 다시 만들기 위한 번호
    const [formKey, setFormKey] = useState(0);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');

    // 성공 여부를 돌려줌 — 화면 상태(loadState)는 처음 불러올 때만 바꿔, 다시 불러오기 실패가 폼·입력을 지우지 않게
    const load = useCallback(async (): Promise<boolean> => {
        try {
            const r = await apiFetch<{ contract: ContractDetail }>(`/api/work/contracts/${encodeURIComponent(id)}`);
            setDetail(r.contract);
            setLoadState('ok');
            setFormKey(k => k + 1);
            return true;
        } catch (e) {
            if (e instanceof ApiError && e.status === 401) router.replace('/login?redirect=/');
            else setLoadState(prev => (prev === 'ok' ? prev : e instanceof ApiError && e.status === 404 ? 'notFound' : 'error'));
            return false;
        }
    }, [id, router]);

    useEffect(() => {
        // 마운트 때 상세 불러오기 (상태 갱신은 응답 뒤)
        void load();
    }, [load]);

    const remove = async () => {
        if (!detail || !window.confirm('이 계약을 삭제할까요? 품목·담당자도 함께 지워지고 되돌릴 수 없어요.')) return;
        setBusy(true);
        setMessage('');
        try {
            await apiFetch(`/api/work/contracts/${detail.id}`, { method: 'DELETE' });
            router.push('/work/contracts');
        } catch (e) {
            setMessage(e instanceof ApiError && e.status === 404 ? '이미 삭제된 계약이에요.' : '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
            setBusy(false);
        }
    };

    return (
        <main className="flex w-full flex-1 flex-col px-4 py-6 lg:px-10 lg:py-8">
            <nav aria-label="경로" className="mb-3 text-[13px] text-muted">
                <Link href="/work/contracts" className="hover:text-ink hover:underline">
                    견적·계약서
                </Link>
                {detail && (
                    <>
                        <span className="mx-2">/</span>
                        <span className="font-semibold text-primary">{detail.docNo}</span>
                    </>
                )}
            </nav>
            {loadState === 'loading' && <Skeleton className="h-96 w-full" />}
            {loadState === 'error' && <ErrorState onRetry={() => void load()} />}
            {loadState === 'notFound' && <ErrorState message="계약을 찾을 수 없어요. 삭제됐거나 주소가 틀렸을 수 있어요." />}
            {detail && loadState === 'ok' && (
                <>
                    {message && (
                        <p role="alert" className="mb-3 rounded-lg bg-rejected-bg px-3 py-2.5 text-sm text-rejected-fg">
                            {message}
                        </p>
                    )}
                    {editing ? (
                        <>
                            <h1 className="mb-4 text-2xl font-bold tracking-tight lg:mb-5 lg:text-[28px]">계약 수정</h1>
                            <ContractForm
                                key={formKey}
                                initial={detail}
                                onCancel={() => setEditing(false)}
                                // 저장 직후: 최신 값을 받은 뒤 보기 모드로 (수정 전 값이 잠깐 보이지 않게). 실패해도 보기 모드 + 안내
                                onSaved={async () => {
                                    setMessage('');
                                    if (!(await load())) setMessage('저장은 됐지만 최신 내용을 불러오지 못했어요. 새로고침해 주세요.');
                                    setEditing(false);
                                }}
                                onReload={async () => {
                                    setMessage('');
                                    if (!(await load())) setMessage('새로 불러오지 못했어요. 입력한 내용은 그대로 있으니 잠시 뒤 다시 눌러 주세요.');
                                }}
                            />
                        </>
                    ) : (
                        <Detail c={detail} busy={busy} onEdit={() => setEditing(true)} onRemove={remove} />
                    )}
                </>
            )}
        </main>
    );
}

// 피그마 '관리자PC_05-2_견적·계약서_상세' — 경로·칩·제목·버튼 / 왼쪽(문서 내용·품목·담당자·운영) | 오른쪽(입금·미수, 세금계산서)
// 시안의 고객 서명·발송 이력·고객에게 재발송·입금 등록·개인결제 등록은 새 기능 단계에서
function Detail({ c, busy, onEdit, onRemove }: { c: ContractDetail; busy: boolean; onEdit: () => void; onRemove: () => void }) {
    const status = contractStatus(c);
    const debt = receivable(c);
    const total = c.total + vat(c.total);
    const paidPct = total > 0 ? Math.min(100, Math.round((c.paidAmount / total) * 100)) : 0;
    // renderItemTable은 모든 값을 이스케이프한 HTML만 만들므로 그대로 넣어도 안전 (lib/contract.ts escapeHtml)
    const tableHtml = renderItemTable(c.items);
    const manager = c.managers.find(m => m.name)?.name;
    return (
        <div className="flex flex-col gap-4 text-sm lg:gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                    <div className="flex flex-wrap gap-1.5">
                        {c.categoryName && <span className="rounded-full border border-line-strong bg-white px-2.5 py-0.5 text-xs font-medium">{c.categoryName}</span>}
                        <Badge tone={STATUS_TONE[status]}>{CONTRACT_STATUS_LABEL[status]}</Badge>
                        {c.invoiceIssued && <Badge tone="info">계산서 발행</Badge>}
                    </div>
                    <h1 className="mt-2 text-2xl font-bold tracking-tight lg:text-[28px]">
                        {c.companyName}
                        {c.projectName && ` · ${c.projectName}`}
                    </h1>
                    <p className="mt-1.5 text-muted">
                        {[c.contractDate && `계약일 ${c.contractDate}`, manager && `담당 ${manager}`, `마지막 수정 ${c.updatedAtKst.slice(0, 16)}`].filter(Boolean).join(' · ')}
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Link href={`/work/contracts/${c.id}/print?kind=estimate`} className={buttonClass('secondary')}>
                        견적서 인쇄
                    </Link>
                    <Link href={`/work/contracts/${c.id}/print?kind=contract`} className={buttonClass('secondary')}>
                        계약서 인쇄
                    </Link>
                    <Link href={`/work/contracts/new?from=${c.id}`} className={buttonClass('secondary')}>
                        복사
                    </Link>
                    <Button variant="secondary" className="text-rejected-fg" disabled={busy} onClick={onRemove}>
                        삭제
                    </Button>
                    <Button disabled={busy} onClick={onEdit}>
                        수정
                    </Button>
                </div>
            </div>

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:gap-5">
                <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
                    <Card title="문서 내용">
                        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                            <Row label="문서번호" value={c.docNo} />
                            <Row label="계약일" value={c.contractDate} />
                            <Row label="작업기간" value={c.workPeriod} />
                            <Row label="납품일" value={c.deliveryDate} />
                            <Row label="사업자번호" value={c.bizNo} />
                            <Row label="대표자" value={c.ceoName} />
                            <Row label="업체 이메일" value={c.companyEmail} wide />
                        </dl>
                        <div className="mt-5">
                            {c.items.length ? (
                                <div
                                    className="overflow-x-auto rounded-xl border border-line [&_.center]:text-center [&_.red]:text-rejected-fg [&_.right]:text-right [&_.sum]:bg-surface [&_.sum]:font-semibold [&_table]:w-full [&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-2.5 [&_th]:bg-surface [&_th]:px-3 [&_th]:py-2.5 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted"
                                    dangerouslySetInnerHTML={{ __html: tableHtml }}
                                />
                            ) : (
                                <p className="rounded-xl bg-surface px-3 py-4 text-center text-muted">품목이 없어요.</p>
                            )}
                        </div>
                    </Card>

                    <Card title="담당자">
                        {c.managers.length ? (
                            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                                {c.managers.map((m, i) => (
                                    <Row key={m.id ?? i} label={m.name || `담당자 ${i + 1}`} value={[m.phone, m.email, m.memo].filter(Boolean).join(' · ')} />
                                ))}
                            </dl>
                        ) : (
                            <p className="text-muted">담당자가 없어요.</p>
                        )}
                    </Card>

                    <Card title="운영·기타">
                        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                            <Row label="운영서버 1" value={c.opsServer1} pre />
                            <Row label="운영서버 2" value={c.opsServer2} pre />
                            <Row label="운영비용" value={c.opsSpend} pre />
                            <Row label="운영 사이트" value={c.opsSite} />
                            <Row label="링크 1" value={c.link1} link />
                            <Row label="링크 2" value={c.link2} link />
                            <Row label="메모" value={c.memo} wide pre />
                            <Row label="작성" value={c.createdAt} />
                            <Row label="마지막 수정" value={c.updatedAtKst} />
                        </dl>
                    </Card>
                </div>

                <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
                    <Card title="입금 · 미수">
                        <dl className="grid grid-cols-[1fr_auto] gap-y-2.5 text-[13px]">
                            <dt className="text-muted">총액 (VAT 포함)</dt>
                            <dd className="text-right font-semibold tabular-nums">{formatWon(total)}</dd>
                            <dt className="text-muted">계약금 · 완료금</dt>
                            <dd className="text-right tabular-nums">
                                {formatWon(c.deposit)} · {formatWon(c.balance)}
                            </dd>
                            <dt className="text-muted">입금</dt>
                            <dd className="text-right font-semibold tabular-nums">{formatWon(c.paidAmount)}</dd>
                            <dt className="self-center text-muted">미수</dt>
                            <dd className={`text-right text-lg font-bold tabular-nums ${debt > 0 ? 'text-rejected-fg' : ''}`}>{formatWon(debt)}</dd>
                        </dl>
                        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface" aria-hidden>
                            <span className="block h-full rounded-full bg-primary" style={{ width: `${paidPct}%` }} />
                        </div>
                        <p className="mt-2 text-xs text-faint">입금 {paidPct}%</p>
                    </Card>

                    <Card title="세금계산서">
                        <dl className="grid grid-cols-[1fr_auto] gap-y-2.5 text-[13px]">
                            <dt className="text-muted">발행 상태</dt>
                            <dd className={`text-right font-semibold ${c.invoiceIssued ? 'text-approved-fg' : 'text-pending-fg'}`}>{c.invoiceIssued ? '발행' : '미발행'}</dd>
                        </dl>
                        <p className="mt-3 text-xs text-faint">발행 여부는 수정 화면의 &apos;계산서 발행&apos;에서 바꿔요.</p>
                    </Card>
                </div>
            </div>
        </div>
    );
}

function Row({ label, value, wide, pre, link }: { label: string; value: string | null; wide?: boolean; pre?: boolean; link?: boolean }) {
    // 링크는 서버가 http(s)만 허용하지만, 화면에서도 한 번 더 확인
    const safeLink = link && value && /^https?:\/\//i.test(value);
    return (
        <div className={`min-w-0 ${wide ? 'col-span-full' : ''}`}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className={`mt-1 break-words ${pre ? 'whitespace-pre-wrap' : 'font-semibold'}`}>
                {safeLink ? (
                    <a href={value} target="_blank" rel="noopener noreferrer" className="font-normal text-primary hover:underline">
                        {value}
                    </a>
                ) : (
                    value || '-'
                )}
            </dd>
        </div>
    );
}
