'use client';

import { X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button } from '@/components/ui/Button';
import { useCanEdit } from '@/components/ui/CanEdit';
import { ErrorState } from '@/components/ui/ErrorState';
import { confirmDelete, toast } from '@/components/ui/Feedback';
import { FIELD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, ApiError } from '@/lib/api';
import { fileSizeText, NOTICE_CATEGORIES, noticeStatus, NOTICE_STATUS_LABEL, toNoticeForm, toNoticePayload, validateNotice, type NoticeCategory, type NoticeFile, type NoticeForm, type NoticeRow } from '@/lib/notice';
import { homepageErrorMessage } from './homepageApi';
import { RichTextEditor } from './RichTextEditor';

const BASE = '/api/admin/homepage/posts/notice';
const SITE = 'https://linkbe.kr';
const MAX_FILES = 10; // 서버 MAX_ATTACH와 같음

// /admin/homepage/notice/new · /<id> — 수정은 글·첨부를 불러온 뒤 폼
export function NoticeEditorLoader({ id }: { id?: number }) {
    if (!id) return <NoticeEditor initial={toNoticeForm()} />;
    return <Loaded id={id} />;
}

function Loaded({ id }: { id: number }) {
    const { state, reload, refresh } = useApiData<{ post: NoticeRow; files: NoticeFile[] }>(`${BASE}/${id}`, undefined, 'GET');
    if (state.status === 'loading') return <Skeleton className="h-96 w-full" />;
    if (state.status === 'error') return <ErrorState onRetry={reload} />;
    return <NoticeEditor key={state.data.post.id} post={state.data.post} initial={toNoticeForm(state.data.post, state.data.files)} onSaved={refresh} />;
}

// 피그마 '관리자PC_46-1' — 왼쪽 분류·제목·본문, 오른쪽 게시 설정(상단 고정·NEW·지금/예약 게시)·첨부파일·검색 노출, 위쪽 미리보기·임시 저장·게시하기
function NoticeEditor({ post, initial, onSaved }: { post?: NoticeRow; initial: NoticeForm; onSaved?: () => void }) {
    const canEdit = useCanEdit();
    const router = useRouter();
    const [form, setForm] = useState<NoticeForm>(initial);
    const [busy, setBusy] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState('');
    const [now] = useState(() => Date.now());
    const set = <K extends keyof NoticeForm>(k: K, v: NoticeForm[K]) => setForm(prev => ({ ...prev, [k]: v }));
    const status = post ? noticeStatus(post, now) : null;
    const published = status === 'visible' || status === 'scheduled';

    const save = async (publish: boolean) => {
        const invalid = validateNotice(form);
        if (invalid) return setError(invalid);
        setBusy(true);
        setError('');
        try {
            const r = await apiFetch<{ id: number }>(post ? `${BASE}/${post.id}` : BASE, { method: 'POST', body: toNoticePayload(form, publish) });
            toast(publish ? (form.scheduled ? '예약했어요' : '게시했어요') : '임시 저장했어요');
            if (!post) return router.replace(`/admin/homepage/notice/${r.id}`);
            onSaved?.();
        } catch (e) {
            setError(e instanceof ApiError && e.reason === 'Invalid date' ? '예약 일시를 확인해 주세요.' : homepageErrorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    const remove = async () => {
        if (!post || !(await confirmDelete({ title: `'${post.title}' 글을 삭제할까요?` }))) return;
        try {
            await apiFetch(`${BASE}/${post.id}`, { method: 'DELETE' });
            toast('삭제했어요');
            router.replace('/admin/homepage/notice');
        } catch (e) {
            setError(homepageErrorMessage(e));
        }
    };

    // 첨부 올리기 — 공개 파일로 저장되고, 글을 저장할 때 이 글에 붙음
    const upload = async (file: File) => {
        setUploading(true);
        setError('');
        try {
            const body = new FormData();
            body.append('file', file);
            const res = await fetch('/node/api/admin/homepage/files/attachment', { method: 'POST', body });
            const data = (await res.json().catch(() => null)) as { id?: number; name?: string; size?: number } | null;
            if (!res.ok || !data?.id) throw new Error();
            set('files', [...form.files, { id: data.id, name: data.name ?? file.name, size: data.size ?? file.size }]);
        } catch {
            setError('파일을 올리지 못했어요. pdf·한글·오피스·이미지·zip, 5MB 이하만 올릴 수 있어요.');
        } finally {
            setUploading(false);
        }
    };

    return (
        <div className="flex flex-col gap-4 lg:gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <Link href="/admin/homepage/notice" className="text-[13px] text-muted hover:text-ink hover:underline">
                        ← 공지사항 목록
                    </Link>
                    <h1 className="mt-1 text-2xl font-bold tracking-tight lg:text-[28px]">{post ? '공지 수정' : '공지 쓰기'}</h1>
                    {status && <p className="mt-1.5 text-sm text-muted">지금 상태: {NOTICE_STATUS_LABEL[status]}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                    {status === 'visible' && (
                        <a href={`${SITE}/notice/${post!.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-full border border-line-strong bg-white px-4 py-2.5 text-sm font-semibold hover:bg-surface">
                            미리보기 ↗
                        </a>
                    )}
                    {canEdit && post && (
                        <Button variant="ghost" className="text-rejected-fg" disabled={busy} onClick={remove}>
                            삭제
                        </Button>
                    )}
                    {canEdit && (
                        <Button variant="secondary" disabled={busy || uploading} onClick={() => save(false)}>
                            {published ? '비공개로 저장' : '임시 저장'}
                        </Button>
                    )}
                    {canEdit && (
                        <Button disabled={busy || uploading} className="bg-ink! hover:bg-ink/85!" onClick={() => save(true)}>
                            {published ? '저장' : form.scheduled ? '예약하기' : '게시하기'}
                        </Button>
                    )}
                </div>
            </div>

            {error && (
                <p role="alert" className="rounded-lg bg-rejected-bg px-3 py-2.5 text-sm text-rejected-fg">
                    {error}
                </p>
            )}

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-5">
                <section className="flex min-w-0 flex-col gap-4 rounded-(--radius-card) bg-white p-5 lg:p-6">
                    <div className="grid gap-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
                        <Field label="분류 *">
                            <select className={FIELD} value={form.category} onChange={e => set('category', e.target.value as NoticeCategory)}>
                                {NOTICE_CATEGORIES.map(c => (
                                    <option key={c.value} value={c.value}>
                                        {c.label}
                                    </option>
                                ))}
                            </select>
                        </Field>
                        <Field label="제목 *">
                            <input className={FIELD} maxLength={200} value={form.title} onChange={e => set('title', e.target.value)} />
                        </Field>
                    </div>
                    <RichTextEditor label="본문" value={form.bodyHtml} onChange={html => set('bodyHtml', html)} />
                </section>

                <div className="flex flex-col gap-4 lg:gap-5">
                    <Card title="게시 설정">
                        <Switch label="상단 고정" hint="목록 맨 위 'TOP' 표시" checked={form.isPinned} onChange={v => set('isPinned', v)} />
                        <Switch label="NEW 표시" hint="게시 후 7일간 표시" checked={form.showNew} onChange={v => set('showNew', v)} />
                        <div className="flex flex-col gap-2 text-[13px]">
                            게시 시점
                            <div className="flex gap-2" role="group" aria-label="게시 시점">
                                {[
                                    [false, '지금 게시'],
                                    [true, '예약 게시'],
                                ].map(([v, label]) => (
                                    <button
                                        key={String(v)}
                                        type="button"
                                        aria-pressed={form.scheduled === v}
                                        onClick={() => set('scheduled', v as boolean)}
                                        className={`rounded-full border px-3.5 py-1.5 text-[13px] font-semibold ${form.scheduled === v ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white'}`}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </div>
                        {form.scheduled && (
                            <Field label="예약 일시 (한국 시간)">
                                <input type="datetime-local" className={FIELD} value={form.publishAt} onChange={e => set('publishAt', e.target.value)} />
                            </Field>
                        )}
                    </Card>

                    <Card title="첨부파일">
                        {form.files.map(f => (
                            <div key={f.id} className="flex items-center gap-2 rounded-lg bg-surface px-3 py-2 text-[13px]">
                                <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
                                <span className="text-xs text-muted">{fileSizeText(f.size)}</span>
                                {canEdit && (
                                    <button type="button" aria-label={`${f.name} 빼기`} onClick={() => set('files', form.files.filter(x => x.id !== f.id))} className="text-muted hover:text-ink">
                                        <X className="size-4" />
                                    </button>
                                )}
                            </div>
                        ))}
                        {canEdit && form.files.length < MAX_FILES && (
                            <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-line-strong px-3 py-3 text-[13px] text-muted hover:bg-surface">
                                {uploading ? '올리는 중…' : '+ 파일 추가 (최대 5MB)'}
                                <input
                                    type="file"
                                    className="sr-only"
                                    disabled={uploading}
                                    onChange={e => {
                                        const file = e.target.files?.[0];
                                        e.target.value = '';
                                        if (file) upload(file);
                                    }}
                                />
                            </label>
                        )}
                        <p className="text-[11px] text-faint">저장해야 글에 붙어요. 웹사이트 글 아래에서 내려받을 수 있어요.</p>
                    </Card>

                    <Card title="검색 노출 (선택)">
                        <Field label="검색 결과 제목">
                            <input className={FIELD} maxLength={200} placeholder="비워두면 글 제목 사용" value={form.seoTitle} onChange={e => set('seoTitle', e.target.value)} />
                        </Field>
                        <Field label="검색 결과 설명">
                            <textarea rows={3} className={`${FIELD} resize-y`} maxLength={300} placeholder="비워두면 본문 앞부분 사용" value={form.seoDesc} onChange={e => set('seoDesc', e.target.value)} />
                        </Field>
                    </Card>
                </div>
            </div>
        </div>
    );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="flex flex-col gap-3 rounded-(--radius-card) bg-white p-5">
            <h2 className="text-[15px] font-bold">{title}</h2>
            {children}
        </section>
    );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-medium">
            {label}
            {children}
        </label>
    );
}

function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
    return (
        <label className="flex cursor-pointer items-center justify-between gap-3 text-[13px]">
            <span>
                {label}
                {hint && <span className="block text-[11px] text-faint">{hint}</span>}
            </span>
            <input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} className="peer sr-only" />
            <span
                aria-hidden
                className="relative h-5 w-9 shrink-0 rounded-full bg-line-strong transition-colors peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4"
            />
        </label>
    );
}
