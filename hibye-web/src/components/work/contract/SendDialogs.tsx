'use client';

import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Modal } from '@/components/leave/Modal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useCanEdit } from '@/components/ui/CanEdit';
import { confirmDelete, toast } from '@/components/ui/Feedback';
import { FIELD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, ApiError } from '@/lib/api';
import type { ContractDetail, DocKind } from '@/lib/contract';

const LABEL: Record<DocKind, string> = { estimate: '견적서', contract: '계약서' };

// 고객에게 보내기(피그마 '관리자PC_05-4') — 사용자 결정: PDF 첨부 대신 '보기 링크'(30일). 지금 보이는 문서(양식을 채운 그대로)를 보냄
export function SendDialog({ contract, kind, doc, onSent, onClose }: { contract: ContractDetail; kind: DocKind; doc: { title: string; css: string; html: string }; onSent: () => void; onClose: () => void }) {
    const label = LABEL[kind];
    const [to, setTo] = useState(() => contract.managers.find(m => m.email.trim())?.email.trim() ?? '');
    const [subject, setSubject] = useState(`[링크비] ${contract.companyName} ${contract.projectName ? `${contract.projectName} ` : ''}${label}`.slice(0, 200));
    const [message, setMessage] = useState(`안녕하세요, 링크비입니다.\n요청하신 ${contract.projectName || label} ${label}를 보내 드려요.\n아래 링크에서 내용을 확인해 주세요.`);
    const [copyToMe, setCopyToMe] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const send = async () => {
        setBusy(true);
        setError('');
        try {
            await apiFetch(`/api/work/contracts/${contract.id}/send`, { method: 'POST', body: { kind, to, subject: subject.trim(), message: message.trim(), copyToMe, ...doc } });
            toast(`${label}를 보냈어요`);
            onSent();
        } catch (e) {
            setError(
                e instanceof ApiError && e.reason === 'Invalid email'
                    ? '받는 사람 이메일을 확인해 주세요. 여러 명은 쉼표로(최대 5명).'
                    : e instanceof ApiError && e.reason === 'Mail failed'
                      ? '메일을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.'
                      : e instanceof ApiError && e.reason === 'Invalid document'
                        ? '문서가 너무 커서 보낼 수 없어요. 양식의 이미지를 줄여 주세요.'
                        : '보내지 못했어요. 입력값을 확인해 주세요.',
            );
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal open title="고객에게 보내기" onClose={() => !busy && onClose()}>
            <p className="-mt-1 mb-4 text-xs text-muted">{label} 보기 링크를 메일로 보내요. 고객은 링크에서 보낸 그대로 확인하고 인쇄·PDF 저장할 수 있어요(30일, 이력에서 끊기 가능).</p>
            <div className="flex flex-col gap-3">
                <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                    받는 사람 (여러 명은 쉼표로)
                    <input className={FIELD} type="text" inputMode="email" value={to} onChange={e => setTo(e.target.value)} placeholder="name@example.com" />
                </label>
                <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                    제목
                    <input className={FIELD} maxLength={200} value={subject} onChange={e => setSubject(e.target.value)} />
                </label>
                <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                    메일 내용
                    <textarea className={`${FIELD} resize-y`} rows={5} maxLength={3000} value={message} onChange={e => setMessage(e.target.value)} />
                    <span className="text-xs font-normal text-faint">아래에 &lsquo;▶ {label} 보기&rsquo; 링크가 붙어요.</span>
                </label>
                <label className="flex items-center gap-2 text-[13px]">
                    <input type="checkbox" checked={copyToMe} onChange={e => setCopyToMe(e.target.checked)} className="size-4 accent-primary" />
                    보낸 메일 사본을 나에게도 받기
                </label>
                {error && (
                    <p role="alert" className="text-sm text-rejected-fg">
                        {error}
                    </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                    <Button variant="secondary" disabled={busy} onClick={onClose}>
                        취소
                    </Button>
                    <Button disabled={busy || !to.trim() || !subject.trim()} onClick={send}>
                        {busy ? '보내는 중…' : '보내기'}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

type Send = { id: number; kind: DocKind; to_email: string; subject: string; created_at: string; expires_at: string; revoked_at: string | null; first_viewed_at: string | null; view_count: number; sent_by_name: string | null };
const WHEN = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

// 발송 이력(피그마 '관리자PC_05-6') — 언제·누구에게·누가, 고객이 열어 봤는지, 링크 끊기
export function SendHistory({ contractId, onClose }: { contractId: number; onClose: () => void }) {
    const canEdit = useCanEdit();
    const { state, refresh } = useApiData<{ sends: Send[] }>(`/api/work/contracts/${contractId}/sends`, undefined, 'GET');
    const [now] = useState(() => Date.now());
    const list = state.status === 'ok' ? state.data.sends : [];
    const revoke = async (s: Send) => {
        if (!(await confirmDelete({ title: '이 보기 링크를 끊을까요?', item: s.to_email, sub: '고객이 더 이상 이 링크로 문서를 열 수 없어요.', okLabel: '링크 끊기' }))) return;
        try {
            await apiFetch(`/api/work/contracts/${contractId}/sends/${s.id}/revoke`, { method: 'POST' });
            toast('링크를 끊었어요');
            refresh();
        } catch {
            toast('끊지 못했어요');
        }
    };
    const status = (s: Send) =>
        s.revoked_at ? (['링크 끊음', 'neutral'] as const) : new Date(s.expires_at).getTime() < now ? (['기간 지남', 'neutral'] as const) : s.first_viewed_at ? ([`열어 봄 ${s.view_count}회`, 'approved'] as const) : (['보냄 · 안 열어 봄', 'info'] as const);
    return (
        <Modal open size="lg" title="발송 이력" onClose={onClose}>
            <p className="-mt-1 mb-4 text-xs text-muted">이 문서를 언제, 누구에게 보냈는지와 고객이 링크를 열어 봤는지 보여요.</p>
            {state.status === 'loading' ? (
                <Skeleton className="h-32 w-full" />
            ) : !list.length ? (
                <p className="rounded-xl bg-surface px-4 py-6 text-center text-sm text-muted">아직 보낸 기록이 없어요.</p>
            ) : (
                <div className="overflow-x-auto rounded-xl border border-line">
                    <table className="w-full min-w-[36rem] text-[13px]">
                        <thead className="bg-surface text-left text-xs text-muted">
                            <tr>
                                <th className="px-3 py-2 font-medium">일시</th>
                                <th className="px-3 py-2 font-medium">문서</th>
                                <th className="px-3 py-2 font-medium">받는 사람</th>
                                <th className="px-3 py-2 font-medium">보낸 사람</th>
                                <th className="px-3 py-2 font-medium">상태</th>
                                <th className="px-3 py-2" />
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                            {list.map(s => {
                                const [text, tone] = status(s);
                                return (
                                    <tr key={s.id}>
                                        <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{WHEN.format(new Date(s.created_at))}</td>
                                        <td className="px-3 py-2.5">{LABEL[s.kind]}</td>
                                        <td className="max-w-48 truncate px-3 py-2.5">{s.to_email}</td>
                                        <td className="px-3 py-2.5">{s.sent_by_name ?? '—'}</td>
                                        <td className="px-3 py-2.5">
                                            <Badge tone={tone}>{text}</Badge>
                                        </td>
                                        <td className="px-3 py-2.5 text-right">
                                            {canEdit && !s.revoked_at && new Date(s.expires_at).getTime() >= now && (
                                                <button type="button" onClick={() => revoke(s)} className="text-xs text-rejected-fg hover:underline">
                                                    링크 끊기
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
            <Button variant="secondary" className="mt-4 w-full" onClick={onClose}>
                닫기
            </Button>
        </Modal>
    );
}
