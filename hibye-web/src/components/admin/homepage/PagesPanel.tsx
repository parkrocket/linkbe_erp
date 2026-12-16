'use client';

import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Modal } from '@/components/leave/Modal';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { TABLE_CARD, TBODY, THEAD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { TextField } from '@/components/ui/TextField';
import type { PageRow, PageVersion } from '@/lib/homepage';
import { apiFetch } from '@/lib/api';
import { NoticeLine } from './HomepageTab';
import { homepageErrorMessage, savePage } from './homepageApi';
import { useCanEdit } from '@/components/ui/CanEdit';
import { confirmDelete, toast } from '@/components/ui/Feedback';
import { RichTextEditor } from './RichTextEditor';

type Notice = { tone: 'ok' | 'error'; text: string } | null;
const DATE = new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

// 안내 페이지(피그마 '관리자PC_19') — 개인정보처리방침 등, 시행일·버전. 저장할 때마다 이전 본문을 버전으로 보관·되돌리기
export function PagesPanel() {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const { state, reload, refresh } = useApiData<{ pages?: PageRow[] }>('/api/admin/homepage/pages', undefined, 'GET');
    const [editing, setEditing] = useState<string | 'new' | null>(null);
    const [notice, setNotice] = useState<Notice>(null);
    const [dirty, setDirty] = useState(false);
    const pages = state.status === 'ok' ? (state.data.pages ?? []) : [];

    return (
        <>
            <NoticeLine notice={notice} />
            <div className="flex justify-end">
                {canEdit && (
                <Button onClick={() => (setDirty(false), setEditing('new'))}>+ 페이지 추가</Button>
                )}
            </div>
            <div className={TABLE_CARD}>
                {state.status === 'loading' && <Skeleton className="h-32 w-full" />}
                {state.status === 'error' && <ErrorState onRetry={reload} />}
                {state.status === 'ok' &&
                    (!pages.length ? (
                        <EmptyState message="안내 페이지가 없어요" />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[32rem] text-sm">
                                <caption className="sr-only">안내 페이지 목록</caption>
                                <thead className={THEAD}>
                                    <tr>
                                        <th scope="col">제목</th>
                                        <th scope="col">주소</th>
                                        <th scope="col" className="w-28">
                                            시행일
                                        </th>
                                        <th scope="col" className="w-16">
                                            버전
                                        </th>
                                        <th scope="col" className="w-32">
                                            수정일
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className={TBODY}>
                                    {pages.map(p => (
                                        <tr key={p.slug} className="hover:bg-surface">
                                            <td>
                                                <button
                                                    type="button"
                                                    onClick={() => (setDirty(false), setEditing(p.slug))}
                                                    className="text-left font-semibold hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                                                >
                                                    {p.title}
                                                </button>
                                            </td>
                                            <td className="text-muted">/policy/{p.slug}</td>
                                            <td className="tabular-nums">{p.effective_date ?? '—'}</td>
                                            <td className="tabular-nums text-muted">v{p.version ?? 1}</td>
                                            <td className="whitespace-nowrap tabular-nums">{DATE.format(new Date(p.updated_at))}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ))}
            </div>
            {editing !== null && (
                <Modal
                    open
                    size="lg"
                    title={editing === 'new' ? '안내 페이지 추가' : '안내 페이지 수정'}
                    onClose={() => setEditing(null)}
                    canClose={() => !dirty || window.confirm('저장하지 않은 변경이 있어요. 닫을까요?')}
                >
                    {editing === 'new' ? (
                        <PageEditor onDone={done} onDirty={() => setDirty(true)} existing={pages.map(x => x.slug)} />
                    ) : (
                        <ExistingPage slug={editing} onDone={done} onDirty={() => setDirty(true)} />
                    )}
                </Modal>
            )}
        </>
    );

    function done(text: string) {
        setEditing(null);
        setNotice({ tone: 'ok', text });
        refresh();
    }
}

function ExistingPage({ slug, onDone, onDirty }: { slug: string; onDone: (text: string) => void; onDirty: () => void }) {
    const { state, reload } = useApiData<{ page?: PageRow }>(`/api/admin/homepage/pages/${slug}`, undefined, 'GET');
    if (state.status === 'loading') return <Skeleton className="h-64 w-full" />;
    if (state.status === 'error' || !state.data.page) return <ErrorState onRetry={reload} />;
    return (
        <>
            <PageEditor page={state.data.page} onDone={onDone} onDirty={onDirty} />
            <Versions slug={slug} current={state.data.page.version ?? 1} onDone={onDone} />
        </>
    );
}

function PageEditor({ page, onDone, onDirty, existing = [] }: { page?: PageRow; onDone: (text: string) => void; onDirty: () => void; existing?: string[] }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const [slug, setSlug] = useState(page?.slug ?? '');
    const [title, setTitle] = useState(page?.title ?? '');
    const [bodyHtml, setBodyHtml] = useState(page?.body_html ?? '');
    const [effectiveDate, setEffectiveDate] = useState(page?.effective_date ?? '');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const save = async () => {
        if (!/^[a-z0-9-]{1,50}$/.test(slug)) return setError('주소 이름은 영문 소문자·숫자·-만 쓸 수 있어요. (예: privacy)');
        if (!page && existing.includes(slug)) return setError('이미 있는 주소예요. 목록에서 그 페이지를 열어 수정해 주세요.');
        if (!title.trim()) return setError('제목을 입력해 주세요.');
        setSaving(true);
        setError('');
        try {
            await savePage(slug, {
                title: title.trim(),
                bodyHtml,
                effectiveDate,
                create: !page,
            });
            toast('저장했어요');
            onDone('저장했어요.');
        } catch (e) {
            setError(homepageErrorMessage(e));
            setSaving(false);
        }
    };

    return (
        <div className="flex flex-col gap-4">
            <TextField
                label="주소 이름 (linkbe.kr/policy/…)"
                name="slug"
                maxLength={50}
                value={slug}
                disabled={!!page}
                onChange={e => (onDirty(), setSlug(e.target.value.toLowerCase()))}
                hint={page ? '만든 뒤에는 바꿀 수 없어요' : '예: privacy'}
            />
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
                <TextField label="제목" name="title" maxLength={200} value={title} onChange={e => (onDirty(), setTitle(e.target.value))} />
                <TextField label="시행일 (선택)" name="effectiveDate" type="date" value={effectiveDate} onChange={e => (onDirty(), setEffectiveDate(e.target.value))} />
            </div>
            <RichTextEditor label="내용" value={bodyHtml} onChange={html => (onDirty(), setBodyHtml(html))} />
            {error && (
                <p role="alert" className="text-sm text-rejected-fg">
                    {error}
                </p>
            )}
            {canEdit && (
            <Button className="self-end" disabled={saving} onClick={save}>
                {saving ? '저장 중…' : page ? `저장 (v${(page.version ?? 1) + 1})` : '저장'}
            </Button>
            )}
        </div>
    );
}

// 이전 버전 — 되돌리기도 새 버전으로 저장(지금 본문은 기록에 남음)
function Versions({ slug, current, onDone }: { slug: string; current: number; onDone: (text: string) => void }) {
    const canEdit = useCanEdit();
    const { state } = useApiData<{ versions?: PageVersion[] }>(`/api/admin/homepage/pages/${slug}/versions`, undefined, 'GET');
    const list = state.status === 'ok' ? (state.data.versions ?? []) : [];
    const restore = async (v: PageVersion) => {
        if (!(await confirmDelete({ title: `v${v.version}으로 되돌릴까요?`, item: v.title, sub: `지금 본문(v${current})은 이전 버전에 남고 v${current + 1}로 저장돼요.`, okLabel: '되돌리기' }))) return;
        try {
            await apiFetch(`/api/admin/homepage/pages/${slug}/versions/${v.id}/restore`, { method: 'POST' });
            toast('되돌렸어요');
            onDone(`v${v.version} 내용으로 되돌렸어요.`);
        } catch (e) {
            toast(homepageErrorMessage(e));
        }
    };
    if (!list.length) return null;
    return (
        <section className="mt-6 border-t border-line pt-4">
            <h3 className="mb-2 text-[13px] font-semibold">이전 버전</h3>
            <ul className="divide-y divide-line rounded-xl border border-line text-sm">
                {list.map(v => (
                    <li key={v.id} className="flex items-center gap-3 px-3 py-2">
                        <span className="w-10 tabular-nums text-muted">v{v.version}</span>
                        <span className="min-w-0 flex-1 truncate">{v.title}</span>
                        <span className="text-xs text-muted tabular-nums">{v.effective_date ? `시행 ${v.effective_date}` : ''}</span>
                        <span className="hidden text-xs text-faint sm:inline">{[v.saved_at && DATE.format(new Date(v.saved_at)), v.saved_by_name].filter(Boolean).join(' · ')}</span>
                        {canEdit && (
                            <button type="button" onClick={() => restore(v)} className="text-xs font-semibold text-primary hover:underline">
                                되돌리기
                            </button>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}
