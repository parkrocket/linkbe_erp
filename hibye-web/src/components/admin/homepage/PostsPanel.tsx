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
import { BOARD_LABEL, validatePostForm, type Board, type FormErrors, type PostForm, type PostRow } from '@/lib/homepage';
import { NoticeLine } from './HomepageTab';
import { PAGE_SIZE, Pager } from './Pager';
import { deletePost, homepageErrorMessage, savePost } from './homepageApi';
import { ImageField } from './ImageField';
import { useCanEdit } from '@/components/ui/CanEdit';
import { confirmDelete, toast } from '@/components/ui/Feedback';
import { RichTextEditor } from './RichTextEditor';

const DATE = new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});
type Notice = { tone: 'ok' | 'error'; text: string } | null;

// 공지사항·포트폴리오 목록 — 숨김 글도 보임(관리용)
export function PostsPanel({ board }: { board: Board }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const [page, setPage] = useState(1);
    const { state, reload, refresh } = useApiData<{
        rows?: PostRow[];
        total?: number;
    }>(`/api/admin/homepage/posts/${board}?page=${page}`, undefined, 'GET');
    const [editing, setEditing] = useState<number | 'new' | null>(null);
    const [notice, setNotice] = useState<Notice>(null);
    const rows = state.status === 'ok' ? (state.data.rows ?? []) : [];

    return (
        <>
            <NoticeLine notice={notice} />
            <div className="flex justify-end">
                {canEdit && (
                <Button onClick={() => setEditing('new')}>{BOARD_LABEL[board]} 쓰기</Button>
                )}
            </div>
            <div className={TABLE_CARD}>
                {state.status === 'loading' && <Skeleton className="h-48 w-full" />}
                {state.status === 'error' && <ErrorState onRetry={reload} />}
                {state.status === 'ok' &&
                    (!rows.length ? (
                        <EmptyState message="글이 없어요" />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[36rem] text-sm">
                                <caption className="sr-only">{BOARD_LABEL[board]} 목록</caption>
                                <thead className={THEAD}>
                                    <tr>
                                        <th scope="col" className="w-16">
                                            번호
                                        </th>
                                        <th scope="col">제목</th>
                                        {board === 'portfolio' && (
                                            <th scope="col" className="w-20">
                                                메인
                                            </th>
                                        )}
                                        <th scope="col" className="w-24">
                                            상태
                                        </th>
                                        <th scope="col" className="w-32">
                                            게시일
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className={TBODY}>
                                    {rows.map((r, i) => (
                                        <tr key={r.id} className="hover:bg-surface">
                                            <td className="tabular-nums text-muted">{(state.data.total ?? 0) - (page - 1) * PAGE_SIZE - i}</td>
                                            <td className="max-w-0">
                                                <button
                                                    type="button"
                                                    onClick={() => setEditing(r.id)}
                                                    className="block max-w-full truncate text-left font-medium hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                                                >
                                                    {r.title}
                                                </button>
                                            </td>
                                            {board === 'portfolio' && <td>{r.show_on_main === 1 ? <Badge tone="info">메인</Badge> : <span className="text-faint">-</span>}</td>}
                                            <td>
                                                <Badge tone={r.is_visible ? 'approved' : 'neutral'}>● {r.is_visible ? '공개' : '숨김'}</Badge>
                                            </td>
                                            <td className="whitespace-nowrap tabular-nums">{DATE.format(new Date(r.created_at))}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ))}
            </div>
            {state.status === 'ok' && <Pager page={page} total={state.data.total ?? 0} onPage={setPage} />}
            {editing !== null && (
                <PostDialog
                    board={board}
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

function PostDialog({ board, id, onClose, onDone }: { board: Board; id: number | null; onClose: () => void; onDone: (text: string) => void }) {
    // 저장하지 않은 변경이 있으면 닫기 전 확인 (배경 클릭·Esc 포함)
    const [dirty, setDirty] = useState(false);
    const markDirty = () => setDirty(true);
    return (
        <Modal
            open
            size="lg"
            title={`${BOARD_LABEL[board]} ${id ? '수정' : '쓰기'}`}
            onClose={onClose}
            canClose={() => !dirty || window.confirm('저장하지 않은 변경이 있어요. 닫을까요?')}
        >
            {id === null ? <PostEditor board={board} onDone={onDone} onDirty={markDirty} /> : <ExistingPost board={board} id={id} onDone={onDone} onDirty={markDirty} />}
        </Modal>
    );
}

// 수정: 본문까지 불러온 뒤 편집기 표시
function ExistingPost({ board, id, onDone, onDirty }: { board: Board; id: number; onDone: (text: string) => void; onDirty: () => void }) {
    const { state, reload } = useApiData<{ post?: PostRow }>(`/api/admin/homepage/posts/${board}/${id}`, undefined, 'GET');
    if (state.status === 'loading') return <Skeleton className="h-64 w-full" />;
    if (state.status === 'error' || !state.data.post) return <ErrorState onRetry={reload} />;
    return <PostEditor board={board} post={state.data.post} onDone={onDone} onDirty={onDirty} />;
}

const toForm = (p?: PostRow): PostForm => ({
    title: p?.title ?? '',
    bodyHtml: p?.body_html ?? '',
    isVisible: p ? p.is_visible === 1 : true,
    client: p?.client ?? '',
    category: p?.category ?? '',
    siteUrl: p?.site_url ?? '',
    showOnMain: p?.show_on_main === 1,
    sortOrder: String(p?.sort_order ?? 0),
    thumbnailFileId: p?.thumbnail_file_id ?? null,
});

function PostEditor({ board, post, onDone, onDirty }: { board: Board; post?: PostRow; onDone: (text: string) => void; onDirty: () => void }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const [form, setForm] = useState<PostForm>(() => toForm(post));
    const [errors, setErrors] = useState<FormErrors<PostForm>>({});
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const set = <K extends keyof PostForm>(key: K, value: PostForm[K]) => {
        onDirty();
        setForm(prev => ({ ...prev, [key]: value }));
    };

    const save = async () => {
        const found = validatePostForm(form);
        setErrors(found);
        if (Object.keys(found).length) return;
        setSaving(true);
        setError('');
        try {
            await savePost(board, post?.id ?? null, form);
            toast('저장했어요');
            onDone('저장했어요.');
        } catch (e) {
            setError(homepageErrorMessage(e));
            setSaving(false);
        }
    };

    const remove = async () => {
        if (!post || !(await confirmDelete({ title: `'${post.title}' 글을 삭제할까요?` }))) return;
        try {
            await deletePost(board, post.id);
            onDone('삭제했어요.');
        } catch (e) {
            setError(homepageErrorMessage(e));
        }
    };

    return (
        <div className="flex flex-col gap-4">
            <TextField label="제목" name="title" maxLength={200} value={form.title} onChange={e => set('title', e.target.value)} error={errors.title} />
            {board === 'portfolio' && (
                <>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <TextField label="고객사" name="client" maxLength={100} value={form.client} onChange={e => set('client', e.target.value)} />
                        <TextField label="분류" name="category" maxLength={50} value={form.category} onChange={e => set('category', e.target.value)} />
                        <TextField
                            label="사이트 주소"
                            name="siteUrl"
                            placeholder="https://"
                            value={form.siteUrl}
                            onChange={e => set('siteUrl', e.target.value)}
                            error={errors.siteUrl}
                        />
                        <TextField
                            label="순서 (클수록 앞)"
                            name="sortOrder"
                            inputMode="numeric"
                            value={form.sortOrder}
                            onChange={e => set('sortOrder', e.target.value)}
                            error={errors.sortOrder}
                        />
                    </div>
                    <ImageField label="대표 이미지" fileId={form.thumbnailFileId} onChange={id => set('thumbnailFileId', id)} />
                    <label className="flex items-center gap-2 text-sm font-medium">
                        <input type="checkbox" checked={form.showOnMain} onChange={e => set('showOnMain', e.target.checked)} className="size-4 accent-primary" />
                        메인 화면에 보이기
                    </label>
                </>
            )}
            <RichTextEditor label="본문" value={form.bodyHtml} onChange={html => set('bodyHtml', html)} />
            <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={form.isVisible} onChange={e => set('isVisible', e.target.checked)} className="size-4 accent-primary" />
                홈페이지에 보이기
            </label>
            {error && (
                <p role="alert" className="text-sm text-rejected-fg">
                    {error}
                </p>
            )}
            <div className="flex justify-end gap-2">
                {post && (
                    canEdit && (
                    <Button variant="ghost" className="mr-auto text-rejected-fg" onClick={remove}>
                        삭제
                    </Button>
                    )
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
