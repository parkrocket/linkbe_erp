'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { groupTemplates, type Category, type DocTemplateSummary } from '@/lib/contract';
import { useCanEdit } from '@/components/ui/CanEdit';
import { DocTemplateEditor } from './DocTemplateEditor';

export const KIND_LABEL = { estimate: '견적서', contract: '계약서' } as const;

// 편집 대상: 기존 양식 id, 새 양식, 또는 기존 양식을 복사한 새 양식
type Editing = number | 'new' | { copyOf: number } | null;

// 양식 — 그룹(기본·고객사)별 목록(종류·이름·분류·기본)과 편집 화면 전환
export function DocTemplatesPanel({ categories, docTemplates, refresh }: { categories: Category[]; docTemplates: DocTemplateSummary[]; refresh: () => void }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const [editing, setEditing] = useState<Editing>(null);
    const categoryName = (id: number | null) => (id == null ? '공통' : (categories.find(c => c.id === id)?.name ?? '(삭제된 분류)'));
    const grouped = groupTemplates(docTemplates);
    const groups = grouped.map(g => g.group).filter(g => g !== '기본');

    const copyOf = editing !== null && typeof editing === 'object' ? editing.copyOf : undefined;
    const selectedId = typeof editing === 'number' ? editing : null;

    // 시안 '관리자PC_20-1' — 왼쪽 양식 목록(그룹별) | 오른쪽 편집
    return (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)] lg:gap-5">
            <section aria-label="양식 목록" className={`rounded-(--radius-card) bg-white p-5 lg:p-6 ${editing !== null ? 'max-lg:hidden' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[17px] font-bold">양식</h2>
                    {canEdit && (
                    <Button onClick={() => setEditing('new')}>+ 새 양식</Button>
                    )}
                </div>
                <p className="mt-3 text-xs leading-relaxed text-muted">고객사별 양식은 기존 양식을 열어 &apos;복사해서 새 양식&apos;으로 만들고 그룹에 고객사 이름을 적어요.</p>
                {!docTemplates.length ? (
                    <EmptyState message="양식이 없어요" />
                ) : (
                    <div className="mt-4 flex flex-col gap-4">
                        {grouped.map(g => (
                            <section key={g.group} aria-label={`${g.group} 양식`}>
                                <h3 className="mb-1.5 text-xs font-semibold text-muted">
                                    {g.group} · {g.items.length}
                                </h3>
                                <ul className="flex flex-col gap-1">
                                    {g.items.map(t => (
                                        <li key={t.id}>
                                            <button
                                                type="button"
                                                aria-current={selectedId === t.id ? 'true' : undefined}
                                                onClick={() => setEditing(t.id)}
                                                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-primary ${
                                                    selectedId === t.id ? 'bg-primary-soft' : 'hover:bg-surface'
                                                }`}
                                            >
                                                <Badge tone={t.kind === 'contract' ? 'info' : 'approved'}>{KIND_LABEL[t.kind]}</Badge>
                                                <span className="min-w-0 flex-1">
                                                    <span className={`block truncate font-semibold ${selectedId === t.id ? 'text-primary' : ''}`}>{t.name}</span>
                                                    <span className="block truncate text-xs text-muted">
                                                        {categoryName(t.categoryId)}
                                                        {t.isDefault && ' · 기본 양식'}
                                                    </span>
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </div>
                )}
            </section>

            <section aria-label="양식 편집" className={`min-w-0 rounded-(--radius-card) bg-white p-5 lg:p-6 ${editing === null ? 'max-lg:hidden' : ''}`}>
                {editing === null ? (
                    <p className="py-16 text-center text-sm text-muted">왼쪽에서 양식을 고르면 여기서 고칠 수 있어요.</p>
                ) : (
                    <DocTemplateEditor
                        key={copyOf ? `copy-${copyOf}` : (editing as number | 'new')}
                        id={copyOf ? 'new' : (editing as number | 'new')}
                        copyFromId={copyOf}
                        categories={categories}
                        groups={groups}
                        onSaved={refresh}
                        onCreated={id => {
                            refresh();
                            setEditing(id);
                        }}
                        onCopy={id => setEditing({ copyOf: id })}
                        onClose={() => setEditing(null)}
                    />
                )}
            </section>
        </div>
    );
}
