'use client';

import { useState, type ReactNode } from 'react';
import { ImageField } from '@/components/admin/homepage/ImageField';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { FIELD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, ApiError } from '@/lib/api';
import { useCanEdit } from '@/components/ui/CanEdit';
import { toast } from '@/components/ui/Feedback';
import {
    COMPANY_FIELDS,
    DESCRIPTION_MAX,
    SEO_PAGES,
    settingsErrorText,
    TITLE_MAX,
    toPayload,
    withDefaults,
    type Company,
    type SeoEntry,
    type SeoPageKey,
    type Settings,
} from '@/lib/siteSettings';

const EMPTY_SEO: SeoEntry = { title: '', description: '', imageFileId: null };

// 사이트 설정 › 회사 정보·검색 노출(피그마 '관리자PC_34') — 저장하면 linkbe.kr이 1분 안에 새 값으로
export function SiteSettingsPage() {
    const { state, reload } = useApiData<Settings>('/api/admin/site-settings', undefined, 'GET');
    if (state.status === 'loading') return <Skeleton className="h-96 w-full" />;
    if (state.status === 'error') return <ErrorState onRetry={reload} />;
    return <Form initial={state.data} />;
}

function Form({ initial }: { initial: Settings }) {
    const [company, setCompany] = useState<Company>(() => withDefaults(initial.company));
    const [seo, setSeo] = useState<Settings['seo']>(initial.seo);
    const [page, setPage] = useState<SeoPageKey>('main');
    const [busy, setBusy] = useState(false);
    const canEdit = useCanEdit(); // 보기 권한만이면 저장 버튼 비활성
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
    const entry = seo[page] ?? EMPTY_SEO;
    const setEntry = (patch: Partial<SeoEntry>) => setSeo(prev => ({ ...prev, [page]: { ...(prev[page] ?? EMPTY_SEO), ...patch } }));
    const pageInfo = SEO_PAGES.find(p => p.key === page)!;

    const save = async () => {
        setBusy(true);
        setMessage(null);
        try {
            await apiFetch('/api/admin/site-settings', { method: 'POST', body: toPayload(company, seo) });
            toast('저장했어요');
            setMessage({ ok: true, text: '저장했어요. linkbe.kr에는 1분 안에 반영돼요.' });
        } catch (e) {
            setMessage({ ok: false, text: settingsErrorText(e instanceof ApiError ? e.reason : undefined) });
        }
        setBusy(false);
    };

    return (
        <div className="flex flex-col gap-4 lg:gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">사이트 설정</h1>
                    <p className="mt-1.5 text-sm text-muted">여기서 바꾼 내용이 linkbe.kr 푸터 · 오시는 길 · 검색 결과에 반영돼요.</p>
                </div>
                <Button disabled={busy || !canEdit} className="bg-ink! hover:bg-ink/85!" onClick={save}>
                    {busy ? '저장 중…' : '변경 사항 저장'}
                </Button>
            </div>
            {message && (
                <p role={message.ok ? 'status' : 'alert'} className={`rounded-lg px-3 py-2.5 text-sm ${message.ok ? 'bg-approved-bg text-approved-fg' : 'bg-rejected-bg text-rejected-fg'}`}>
                    {message.text}
                </p>
            )}

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-5">
                <Card title="회사 정보">
                    <div className="grid gap-3 sm:grid-cols-2">
                        {COMPANY_FIELDS.map(([k, label]) => (
                            <label key={k} className={`flex flex-col gap-1.5 text-[13px] font-medium ${k === 'address' || k === 'privacyOfficer' ? 'sm:col-span-2' : ''}`}>
                                {label}
                                <input maxLength={200} className={`${FIELD} bg-surface`} value={company[k]} onChange={e => setCompany(prev => ({ ...prev, [k]: e.target.value }))} />
                            </label>
                        ))}
                    </div>
                </Card>

                <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
                    <Card
                        title="검색 노출 설정"
                        action={
                            <select aria-label="페이지" className={`${FIELD} py-1.5 text-[13px]`} value={page} onChange={e => setPage(e.target.value as SeoPageKey)}>
                                {SEO_PAGES.map(p => (
                                    <option key={p.key} value={p.key}>
                                        페이지: {p.label}
                                        {seo[p.key] ? ' ●' : ''}
                                    </option>
                                ))}
                            </select>
                        }
                    >
                        <Counted label="검색 결과 제목" max={TITLE_MAX} length={entry.title.length}>
                            <input maxLength={TITLE_MAX} className={`${FIELD} bg-surface`} value={entry.title} onChange={e => setEntry({ title: e.target.value })} placeholder="비우면 지금 제목 그대로" />
                        </Counted>
                        <Counted label="검색 결과 설명" max={DESCRIPTION_MAX} length={entry.description.length}>
                            <textarea rows={3} maxLength={DESCRIPTION_MAX} className={`${FIELD} bg-surface`} value={entry.description} onChange={e => setEntry({ description: e.target.value })} placeholder="비우면 지금 설명 그대로" />
                        </Counted>
                        <ImageField label="공유 미리보기 이미지 (1200×630 권장)" fileId={entry.imageFileId} onChange={id => setEntry({ imageFileId: id })} />
                    </Card>
                    <Card title="검색 결과 미리보기">
                        <p className="text-xs text-muted">linkbe.kr{pageInfo.path === '/' ? '' : pageInfo.path}</p>
                        <p className="mt-1 text-lg leading-snug font-semibold text-primary">{entry.title || `(지금 ${pageInfo.label} 제목)`}</p>
                        <p className="mt-1 text-[13px] leading-relaxed text-muted">{entry.description || '(지금 설명 그대로)'}</p>
                    </Card>
                </div>
            </div>
            <p className="text-xs text-faint">● 표시는 검색 문구를 따로 정한 페이지예요. 견적 요청 화면은 이번엔 바꿀 수 없어요.</p>
        </div>
    );
}

function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
    return (
        <section className="flex min-w-0 flex-col gap-3 rounded-(--radius-card) bg-white p-5 lg:p-6">
            <div className="flex items-center justify-between gap-2">
                <h2 className="text-[17px] font-bold">{title}</h2>
                {action}
            </div>
            {children}
        </section>
    );
}

function Counted({ label, max, length, children }: { label: string; max: number; length: number; children: ReactNode }) {
    return (
        <label className="flex flex-col gap-1.5 text-[13px] font-medium">
            <span className="flex justify-between">
                {label} ({max}자 이내)
                <span className={`tabular-nums ${length > max ? 'text-rejected-fg' : 'text-faint'}`}>
                    {length}/{max}
                </span>
            </span>
            {children}
        </label>
    );
}
