'use client';

import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Modal } from '@/components/leave/Modal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { PillTabs, TABLE_CARD, TBODY, THEAD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { TextField } from '@/components/ui/TextField';
import { MAX_MAIN_FAQS, type FaqRow } from '@/lib/homepage';
import { NoticeLine } from './HomepageTab';
import { deleteFaq, homepageErrorMessage, moveFaq, saveFaq } from './homepageApi';
import { useCanEdit } from '@/components/ui/CanEdit';
import { confirmDelete, toast } from '@/components/ui/Feedback';
import { RichTextEditor } from './RichTextEditor';

type Notice = { tone: 'ok' | 'error'; text: string } | null;

// FAQ(피그마 '관리자PC_46-2') — 분류·질문·답·순서(▲▼)·메인 노출(최대 5개)·보이기
export function FaqPanel() {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const { state, reload, refresh } = useApiData<{ faqs?: FaqRow[] }>('/api/admin/homepage/faqs', undefined, 'GET');
    const [editing, setEditing] = useState<FaqRow | 'new' | null>(null);
    const [notice, setNotice] = useState<Notice>(null);
    const [dirty, setDirty] = useState(false);
    const all = state.status === 'ok' ? (state.data.faqs ?? []) : [];
    // 분류 알약 — 있는 분류만(빈 분류는 '기타')
    const [cat, setCat] = useState('');
    const categories = [...new Set(all.map(f => f.category || '기타'))];
    const faqs = cat ? all.filter(f => (f.category || '기타') === cat) : all;
    const mainCount = all.filter(f => f.show_on_main).length;

    const move = async (id: number, direction: 'up' | 'down') => {
        try {
            await moveFaq(id, direction);
            refresh();
        } catch (e) {
            setNotice({ tone: 'error', text: homepageErrorMessage(e) });
        }
    };

    return (
        <>
            <NoticeLine notice={notice} />
            <div className="flex flex-wrap items-center justify-between gap-3">
                <PillTabs label="분류" value={cat} onChange={setCat} items={[{ value: '', label: '전체', count: all.length }, ...categories.map(c => ({ value: c, label: c, count: all.filter(f => (f.category || '기타') === c).length }))]} />
                {canEdit && (
                <Button onClick={() => (setDirty(false), setEditing('new'))}>질문 추가</Button>
                )}
            </div>
            <div className={TABLE_CARD}>
                {state.status === 'loading' && <Skeleton className="h-48 w-full" />}
                {state.status === 'error' && <ErrorState onRetry={reload} />}
                {state.status === 'ok' &&
                    (!faqs.length ? (
                        <EmptyState message="FAQ가 없어요" />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[32rem] text-sm">
                                <caption className="sr-only">FAQ 목록</caption>
                                <thead className={THEAD}>
                                    <tr>
                                        <th scope="col" className="w-16">
                                            순서
                                        </th>
                                        <th scope="col" className="w-24">
                                            분류
                                        </th>
                                        <th scope="col">질문</th>
                                        <th scope="col" className="w-20">
                                            메인 노출
                                        </th>
                                        <th scope="col" className="w-24">
                                            상태
                                        </th>
                                        <th scope="col" className="w-24">
                                            <span className="sr-only">순서 바꾸기</span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className={TBODY}>
                                    {faqs.map((f, i) => (
                                        <tr key={f.id} className="hover:bg-surface">
                                            <td className="tabular-nums text-muted">{i + 1}</td>
                                            <td className="text-muted">{f.category || '—'}</td>
                                            <td className="max-w-0">
                                                <button
                                                    type="button"
                                                    onClick={() => (setDirty(false), setEditing(f))}
                                                    className="block max-w-full truncate text-left font-medium hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                                                >
                                                    {f.question}
                                                </button>
                                            </td>
                                            <td>{f.show_on_main ? <Badge tone="info">메인</Badge> : <span className="text-faint">-</span>}</td>
                                            <td>
                                                <Badge tone={f.is_visible ? 'approved' : 'neutral'}>● {f.is_visible ? '공개' : '숨김'}</Badge>
                                            </td>
                                            <td>
                                                <div className="flex justify-end gap-1">
                                                    {canEdit && !cat && (
                                                    <IconButton label="위로" disabled={i === 0} onClick={() => move(f.id, 'up')}>
                                                        <ChevronUp className="size-4" />
                                                    </IconButton>
                                                    )}
                                                    {canEdit && !cat && (
                                                    <IconButton label="아래로" disabled={i === faqs.length - 1} onClick={() => move(f.id, 'down')}>
                                                        <ChevronDown className="size-4" />
                                                    </IconButton>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ))}
            </div>
            <p className="rounded-(--radius-card) bg-white px-4 py-3 text-[13px] text-muted">
                자주 묻는 질문은 웹사이트 고객센터에 보이고, 메인 노출을 켠 질문은 메인 페이지에도 보여요(최대 {MAX_MAIN_FAQS}개 · 지금 {mainCount}개). 순서는 전체 보기에서 ▲▼로 바꿔요.
            </p>
            {editing !== null && (
                <Modal
                    open
                    size="lg"
                    title={editing === 'new' ? 'FAQ 추가' : 'FAQ 수정'}
                    onClose={() => setEditing(null)}
                    canClose={() => !dirty || window.confirm('저장하지 않은 변경이 있어요. 닫을까요?')}
                >
                    <FaqEditor
                        categories={categories.filter(c => c !== '기타')}
                        onDirty={() => setDirty(true)}
                        faq={editing === 'new' ? undefined : editing}
                        onDone={text => {
                            setEditing(null);
                            setNotice({ tone: 'ok', text });
                            refresh();
                        }}
                    />
                </Modal>
            )}
        </>
    );
}

function FaqEditor({ faq, categories, onDone, onDirty }: { faq?: FaqRow; categories: string[]; onDone: (text: string) => void; onDirty: () => void }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const [question, setQuestion] = useState(faq?.question ?? '');
    const [answerHtml, setAnswerHtml] = useState(faq?.answer_html ?? '');
    const [isVisible, setIsVisible] = useState(faq ? faq.is_visible === 1 : true);
    const [category, setCategory] = useState(faq?.category ?? '');
    const [showOnMain, setShowOnMain] = useState(faq?.show_on_main === 1);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const save = async () => {
        if (!question.trim()) return setError('질문을 입력해 주세요.');
        setSaving(true);
        setError('');
        try {
            await saveFaq(faq?.id ?? null, {
                question: question.trim(),
                answerHtml,
                isVisible,
                category: category.trim(),
                showOnMain,
            });
            toast('저장했어요');
            onDone('저장했어요.');
        } catch (e) {
            setError(homepageErrorMessage(e));
            setSaving(false);
        }
    };
    const remove = async () => {
        if (!faq || !(await confirmDelete({ title: '이 FAQ를 삭제할까요?' }))) return;
        try {
            await deleteFaq(faq.id);
            onDone('삭제했어요.');
        } catch (e) {
            setError(homepageErrorMessage(e));
        }
    };

    return (
        <div className="flex flex-col gap-4">
            <TextField label="분류 (예: 비용·제작·결제)" name="category" maxLength={30} list="faq-categories" value={category} onChange={e => (onDirty(), setCategory(e.target.value))} />
            <datalist id="faq-categories">
                {categories.map(c => (
                    <option key={c} value={c} />
                ))}
            </datalist>
            <TextField label="질문" name="question" maxLength={300} value={question} onChange={e => (onDirty(), setQuestion(e.target.value))} />
            <RichTextEditor label="답변" value={answerHtml} onChange={html => (onDirty(), setAnswerHtml(html))} />
            <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={isVisible} onChange={e => (onDirty(), setIsVisible(e.target.checked))} className="size-4 accent-primary" />
                홈페이지에 보이기
            </label>
            <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={showOnMain} onChange={e => (onDirty(), setShowOnMain(e.target.checked))} className="size-4 accent-primary" />
                메인 페이지에도 노출 (최대 {MAX_MAIN_FAQS}개)
            </label>
            {error && (
                <p role="alert" className="text-sm text-rejected-fg">
                    {error}
                </p>
            )}
            <div className="flex justify-end gap-2">
                {faq && (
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

export function IconButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
            className="rounded-md p-1 text-muted hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-30"
        >
            {children}
        </button>
    );
}
