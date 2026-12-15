'use client';

import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { useCanEdit } from '@/components/ui/CanEdit';
import { apiFetch } from '@/lib/api';

type Item = { key: string; title: string; state: 'ok' | 'setup' | 'soon'; desc: string; channels?: string[]; info?: [string, string][]; testable: boolean };
const BADGE = {
    ok: ['연결됨', 'bg-approved-bg text-approved-fg'],
    setup: ['설정 필요', 'bg-pending-bg text-pending-fg'],
    soon: ['준비 중', 'bg-surface text-muted'],
} as const;

// 사이트 설정 › 연동(피그마 '관리자PC_35') — 상태 보기·연결 테스트만. 비밀값 보기·바꾸기는 서버 설정에서(화면엔 없음)
export function IntegrationsPage() {
    const { state, reload } = useApiData<{ items: Item[] }>('/api/admin/integrations', undefined, 'GET');
    return (
        <div className="flex flex-col gap-4 lg:gap-5">
            <div>
                <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">사이트 설정</h1>
                <p className="mt-1.5 text-sm text-muted">웹사이트와 관리자에 연결된 외부 서비스 상태를 보고 연결을 시험해요. 키·비밀번호는 서버 설정에서만 바꿀 수 있어요.</p>
            </div>
            {state.status === 'loading' && <Skeleton className="h-72 w-full" />}
            {state.status === 'error' && <ErrorState onRetry={reload} />}
            {state.status === 'ok' && (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 lg:gap-5">
                    {state.data.items.map(i => (
                        <Card key={i.key} item={i} />
                    ))}
                </div>
            )}
        </div>
    );
}

function Card({ item: i }: { item: Item }) {
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
    const [label, tone] = BADGE[i.state];
    const canEdit = useCanEdit(); // 연결 테스트(Slack 시험 메시지)는 수정 권한
    const test = async () => {
        setBusy(true);
        setResult(null);
        try {
            setResult(await apiFetch<{ ok: boolean; message: string }>(`/api/admin/integrations/${i.key}/test`, { method: 'POST' }));
        } catch {
            setResult({ ok: false, message: '테스트를 실행하지 못했어요. 잠시 뒤 다시 시도해 주세요.' });
        }
        setBusy(false);
    };
    return (
        <section className="flex flex-col gap-3 rounded-(--radius-card) bg-white p-5 lg:p-6">
            <div className="flex items-start gap-3">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface text-sm font-bold text-muted">
                    {i.title.slice(0, 1)}
                </span>
                <div className="min-w-0">
                    <h2 className="text-[17px] font-bold">{i.title}</h2>
                    <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${tone}`}>{label}</span>
                </div>
            </div>
            <p className="text-[13px] text-muted">{i.desc}</p>
            {(i.channels?.length || i.info?.length) && (
                <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-2 rounded-xl bg-surface p-3 text-[13px]">
                    {i.channels && (
                        <>
                            <dt className="text-muted">알림 채널</dt>
                            <dd className="font-semibold break-words">{i.channels.join(' · ')}</dd>
                        </>
                    )}
                    {i.info?.map(([k, v]) => (
                        <div key={k} className="contents">
                            <dt className="text-muted">{k}</dt>
                            <dd className="font-semibold break-words">{v}</dd>
                        </div>
                    ))}
                </dl>
            )}
            {result && (
                <p role="status" className={`rounded-lg px-3 py-2 text-[13px] ${result.ok ? 'bg-approved-bg text-approved-fg' : 'bg-rejected-bg text-rejected-fg'}`}>
                    {result.message}
                </p>
            )}
            {i.testable && canEdit && (
                <Button variant="secondary" className="mt-auto self-start" disabled={busy} onClick={test}>
                    {busy ? '확인 중…' : '연결 테스트'}
                </Button>
            )}
        </section>
    );
}
