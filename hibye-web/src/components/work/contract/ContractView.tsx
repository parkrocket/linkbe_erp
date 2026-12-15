'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button, buttonClass } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, ApiError } from '@/lib/api';
import type { ContractDetail } from '@/lib/contract';
import { useCanEdit } from '@/components/ui/CanEdit';
import { confirmDelete } from '@/components/ui/Feedback';
import { ContractForm } from './ContractForm';

// 계약 화면 — 보기 화면 없이 바로 수정(12-14 사용자 요청). 위쪽에 목록·인쇄·복사·삭제
export function ContractView({ id }: { id: string }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const router = useRouter();
    const [detail, setDetail] = useState<ContractDetail | null>(null);
    const [loadState, setLoadState] = useState<'loading' | 'ok' | 'notFound' | 'error'>('loading');
    // 새로 불러올 때 폼을 새 값으로 다시 만들기 위한 번호
    const [formKey, setFormKey] = useState(0);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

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
        if (!detail || !(await confirmDelete({ title: '이 계약을 삭제할까요? 품목·담당자도 함께 지워지고 되돌릴 수 없어요.' }))) return;
        setBusy(true);
        setMessage(null);
        try {
            await apiFetch(`/api/work/contracts/${detail.id}`, { method: 'DELETE' });
            router.push('/work/contracts');
        } catch (e) {
            setMessage({ ok: false, text: e instanceof ApiError && e.status === 404 ? '이미 삭제된 계약이에요.' : '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.' });
            setBusy(false);
        }
    };

    return (
        <main className="flex w-full flex-1 flex-col px-4 py-6 lg:px-10 lg:py-8">
            {loadState === 'loading' && <Skeleton className="h-96 w-full" />}
            {loadState === 'error' && <ErrorState onRetry={() => void load()} />}
            {loadState === 'notFound' && <ErrorState message="계약을 찾을 수 없어요. 삭제됐거나 주소가 틀렸을 수 있어요." />}
            {detail && loadState === 'ok' && (
                <>
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-3 lg:mb-5">
                        <div className="min-w-0">
                            <p className="text-[13px] text-muted">문서번호 {detail.docNo}</p>
                            <h1 className="mt-1 truncate text-2xl font-bold tracking-tight lg:text-[28px]">{detail.companyName}</h1>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {/* 목록은 같은 화면으로 돌아가므로 거른 조건이 그대로 남음(cacheComponents가 떠난 화면을 보관) */}
                            <Link href="/work/contracts" className={buttonClass('secondary')}>
                                목록보기
                            </Link>
                            <Link href={`/work/contracts/${detail.id}/print?kind=estimate`} className={buttonClass('secondary')}>
                                견적서 인쇄
                            </Link>
                            <Link href={`/work/contracts/${detail.id}/print?kind=contract`} className={buttonClass('secondary')}>
                                계약서 인쇄
                            </Link>
                            {canEdit && (
                            <Link href={`/work/contracts/new?from=${detail.id}`} className={buttonClass('secondary')}>
                                복사
                            </Link>
                            )}
                            {canEdit && (
                            <Button variant="secondary" className="text-rejected-fg" disabled={busy} onClick={remove}>
                                삭제
                            </Button>
                            )}
                        </div>
                    </div>
                    {message && (
                        <p
                            role={message.ok ? 'status' : 'alert'}
                            className={`mb-3 rounded-lg px-3 py-2.5 text-sm ${message.ok ? 'bg-approved-bg text-approved-fg' : 'bg-rejected-bg text-rejected-fg'}`}
                        >
                            {message.text}
                        </p>
                    )}
                    <ContractForm
                        key={formKey}
                        initial={detail}
                        onCancel={() => router.push('/work/contracts')}
                        // 저장 직후: 최신 값으로 폼을 다시 채우고 그대로 수정 화면에 머묾
                        onSaved={async () => {
                            setMessage(
                                (await load())
                                    ? { ok: true, text: '저장했어요.' }
                                    : { ok: false, text: '저장은 됐지만 최신 내용을 불러오지 못했어요. 새로고침해 주세요.' },
                            );
                        }}
                        onReload={async () => {
                            setMessage(null);
                            if (!(await load())) setMessage({ ok: false, text: '새로 불러오지 못했어요. 입력한 내용은 그대로 있으니 잠시 뒤 다시 눌러 주세요.' });
                        }}
                    />
                </>
            )}
        </main>
    );
}
