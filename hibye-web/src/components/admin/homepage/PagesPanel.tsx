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
import type { PageRow } from '@/lib/homepage';
import { NoticeLine } from './HomepageTab';
import { homepageErrorMessage, savePage } from './homepageApi';
import { useCanEdit } from '@/components/ui/CanEdit';
import { toast } from '@/components/ui/Feedback';
import { RichTextEditor } from './RichTextEditor';

type Notice = { tone: 'ok' | 'error'; text: string } | null;
const DATE = new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

// 안내 페이지(개인정보처리방침·이메일무단수집거부 등) — 주소는 linkbe.kr/policy/{영문 이름}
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
    return <PageEditor page={state.data.page} onDone={onDone} onDirty={onDirty} />;
}

function PageEditor({ page, onDone, onDirty, existing = [] }: { page?: PageRow; onDone: (text: string) => void; onDirty: () => void; existing?: string[] }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const [slug, setSlug] = useState(page?.slug ?? '');
    const [title, setTitle] = useState(page?.title ?? '');
    const [bodyHtml, setBodyHtml] = useState(page?.body_html ?? '');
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
            <TextField label="제목" name="title" maxLength={200} value={title} onChange={e => (onDirty(), setTitle(e.target.value))} />
            <RichTextEditor label="내용" value={bodyHtml} onChange={html => (onDirty(), setBodyHtml(html))} />
            {error && (
                <p role="alert" className="text-sm text-rejected-fg">
                    {error}
                </p>
            )}
            {canEdit && (
            <Button className="self-end" disabled={saving} onClick={save}>
                {saving ? '저장 중…' : '저장'}
            </Button>
            )}
        </div>
    );
}
