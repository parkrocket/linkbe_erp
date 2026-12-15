'use client';

import { X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { FIELD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, ApiError } from '@/lib/api';
import { useCanEdit } from '@/components/ui/CanEdit';
import { emptyJobForm, EMPLOYMENT_TYPES, JOB_GROUPS, JOB_STATUS_LABEL, recruitErrorText, toJobForm, toJobPayload, type Job, type JobForm as Form } from '@/lib/recruit';

const SITE = 'https://linkbe.kr';

// 등록(id 없음, fromId면 그 공고 복사)·수정(id) — 불러온 뒤 폼을 그림
// saved: 새 공고를 저장하고 수정 화면으로 옮겨 왔을 때 안내(open = 게시, draft = 임시 저장)
export function JobFormLoader({ id, fromId, saved }: { id?: number; fromId?: number; saved?: string }) {
    const loadId = id ?? fromId;
    if (!loadId) return <JobFormView initial={emptyJobForm()} />;
    return <Loaded loadId={loadId} editing={Boolean(id)} saved={saved} />;
}

function Loaded({ loadId, editing, saved }: { loadId: number; editing: boolean; saved?: string }) {
    const { state, reload, refresh } = useApiData<{ job: Job }>(`/api/admin/recruit/jobs/${loadId}`, undefined, 'GET');
    if (state.status === 'loading') return <Skeleton className="h-96 w-full" />;
    if (state.status === 'error') return <ErrorState onRetry={reload} />;
    const job = state.data.job;
    // 수정: 저장 뒤 공고를 다시 받아 상태(임시저장 → 모집중)를 반영(폼 입력은 그대로)
    return editing ? <JobFormView key={job.id} job={job} initial={toJobForm(job)} onSaved={refresh} saved={saved} /> : <JobFormView initial={{ ...toJobForm(job), title: `${job.title} (복사)` }} />;
}

// 피그마 '관리자PC_45-1' — 왼쪽 기본 정보·공고 내용, 오른쪽 모집 기간·전형·제출 서류·지원 알림, 위쪽 미리보기·임시 저장·공고 게시
function JobFormView({ job, initial, onSaved, saved }: { job?: Job; initial: Form; onSaved?: () => void; saved?: string }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const router = useRouter();
    const [form, setForm] = useState<Form>(initial);
    const [stageInput, setStageInput] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(() =>
        saved === 'open' ? { ok: true, text: '공고를 게시했어요. 웹사이트 채용 목록에 보여요.' } : saved === 'draft' ? { ok: true, text: '임시 저장했어요.' } : null,
    );
    const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(prev => ({ ...prev, [k]: v }));
    const published = job?.status === 'open';

    const save = async (publish: boolean) => {
        setBusy(true);
        setMessage(null);
        try {
            const r = await apiFetch<{ id: number }>(job ? `/api/admin/recruit/jobs/${job.id}` : '/api/admin/recruit/jobs', { method: 'POST', body: toJobPayload(form, publish) });
            if (!job) return router.replace(`/admin/recruit/${r.id}?saved=${publish ? 'open' : 'draft'}`);
            setMessage({ ok: true, text: publish ? '공고를 게시했어요. 웹사이트 채용 목록에 보여요.' : '저장했어요.' });
            onSaved?.();
            router.refresh();
        } catch (e) {
            setMessage({ ok: false, text: recruitErrorText(e instanceof ApiError ? e.reason : undefined) });
        } finally {
            setBusy(false);
        }
    };
    const addStage = () => {
        const v = stageInput.trim().replaceAll(',', ' ');
        if (!v || form.stages.length >= 10 || form.stages.includes(v)) return;
        set('stages', [...form.stages, v.slice(0, 20)]);
        setStageInput('');
    };

    return (
        <div className="flex flex-col gap-4 lg:gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <Link href="/admin/recruit" className="text-[13px] text-muted hover:text-ink hover:underline">
                        ← 채용공고 목록
                    </Link>
                    <h1 className="mt-1 text-2xl font-bold tracking-tight lg:text-[28px]">{job ? '채용공고 수정' : '채용공고 등록'}</h1>
                    {job && <p className="mt-1.5 text-sm text-muted">지금 상태: {JOB_STATUS_LABEL[job.status]}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                    {published && (
                        <a href={`${SITE}/recruit/${job.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-full border border-line-strong bg-white px-4 py-2.5 text-sm font-semibold hover:bg-surface">
                            미리보기 ↗
                        </a>
                    )}
                    {canEdit && (
                    <Button variant="secondary" disabled={busy} onClick={() => save(false)}>
                        {published ? '저장' : '임시 저장'}
                    </Button>
                    )}
                    {!published && (
                        canEdit && (
                        <Button disabled={busy} className="bg-ink! hover:bg-ink/85!" onClick={() => save(true)}>
                            공고 게시
                        </Button>
                        )
                    )}
                </div>
            </div>

            {message && (
                <p role={message.ok ? 'status' : 'alert'} className={`rounded-lg px-3 py-2.5 text-sm ${message.ok ? 'bg-approved-bg text-approved-fg' : 'bg-rejected-bg text-rejected-fg'}`}>
                    {message.text}
                </p>
            )}

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-5">
                <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
                    <Section title="기본 정보">
                        <Field label="공고 제목 *">
                            <input maxLength={200} className={FIELD} value={form.title} onChange={e => set('title', e.target.value)} placeholder="예: 프론트엔드 개발자 (React · Next.js)" />
                        </Field>
                        <div className="grid gap-3 sm:grid-cols-3">
                            <Field label="직군 *">
                                <select className={FIELD} value={form.jobGroup} onChange={e => set('jobGroup', e.target.value)}>
                                    {JOB_GROUPS.map(g => (
                                        <option key={g}>{g}</option>
                                    ))}
                                </select>
                            </Field>
                            <Field label="경력">
                                <input maxLength={50} className={FIELD} value={form.career} onChange={e => set('career', e.target.value)} placeholder="예: 경력 3년 이상, 신입" />
                            </Field>
                            <Field label="고용 형태 *">
                                <select className={FIELD} value={form.employmentType} onChange={e => set('employmentType', e.target.value)}>
                                    {EMPLOYMENT_TYPES.map(t => (
                                        <option key={t}>{t}</option>
                                    ))}
                                </select>
                            </Field>
                        </div>
                    </Section>
                    <Section title="공고 내용">
                        {(
                            [
                                ['duties', '이런 일을 해요'],
                                ['requirements', '이런 분을 찾아요'],
                                ['preferred', '이런 분이면 더 좋아요'],
                                ['conditions', '근무 조건'],
                            ] as const
                        ).map(([k, label]) => (
                            <Field key={k} label={label}>
                                <textarea rows={k === 'conditions' ? 2 : 4} maxLength={10000} className={FIELD} value={form[k]} onChange={e => set(k, e.target.value)} placeholder={k === 'conditions' ? '근무지 · 근무 시간 · 급여 기준 등' : '한 줄에 하나씩 적으면 목록으로 보여요'} />
                            </Field>
                        ))}
                    </Section>
                </div>

                <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
                    <Section title="모집 기간">
                        <div role="group" aria-label="모집 기간" className="flex gap-2">
                            {(
                                [
                                    ['deadline', '마감일 지정'],
                                    ['always', '상시 채용'],
                                ] as const
                            ).map(([v, label]) => (
                                <button
                                    key={v}
                                    type="button"
                                    aria-pressed={form.periodType === v}
                                    onClick={() => set('periodType', v)}
                                    className={`rounded-full border px-3.5 py-1.5 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-primary ${
                                        form.periodType === v ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white hover:bg-surface'
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        <Field label="마감일">
                            <input type="date" disabled={form.periodType === 'always'} className={`${FIELD} disabled:bg-surface`} value={form.periodType === 'always' ? '' : form.deadline} onChange={e => set('deadline', e.target.value)} />
                        </Field>
                        <Switch checked={form.autoClose} onChange={v => set('autoClose', v)} label="마감일에 자동 마감" hint="다음 날 0시에 상태가 '마감'으로 바뀌어요" />
                    </Section>
                    <Section title="전형 · 제출 서류">
                        <ul className="flex flex-wrap gap-1.5" aria-label="전형">
                            {form.stages.map(s => (
                                <li key={s} className="inline-flex items-center gap-1 rounded-md bg-primary-soft px-2 py-1 text-xs font-semibold text-primary">
                                    {s}
                                    <button type="button" aria-label={`${s} 빼기`} onClick={() => set('stages', form.stages.filter(x => x !== s))} className="rounded hover:bg-white/60">
                                        <X aria-hidden className="size-3" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                        <div className="flex gap-2">
                            <input
                                aria-label="전형 추가"
                                maxLength={20}
                                className={`${FIELD} min-w-0 flex-1 py-2`}
                                value={stageInput}
                                onChange={e => setStageInput(e.target.value)}
                                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addStage())}
                                placeholder="전형 추가 (예: 과제)"
                            />
                            <Button variant="secondary" onClick={addStage}>
                                추가
                            </Button>
                        </div>
                        <Switch checked disabled label="이력서 (필수)" onChange={() => {}} />
                        <Switch checked={form.wantPortfolio} onChange={v => set('wantPortfolio', v)} label="포트폴리오 (선택)" />
                        <Switch checked={form.wantIntro} onChange={v => set('wantIntro', v)} label="자기소개 (선택)" />
                    </Section>
                    <Section title="지원 알림">
                        <Field label="새 지원서 알림 받을 메일">
                            <input type="email" maxLength={150} className={FIELD} value={form.notifyEmail} onChange={e => set('notifyEmail', e.target.value)} placeholder="recruit@linkbe.kr" />
                        </Field>
                        <p className="text-xs text-faint">메일 발송 설정 전까지는 Slack #hibye-관리와 hibye 알림으로 알려요.</p>
                    </Section>
                </div>
            </div>
        </div>
    );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="flex flex-col gap-3 rounded-(--radius-card) bg-white p-5 lg:p-6">
            <h2 className="text-[17px] font-bold">{title}</h2>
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

function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
    return (
        <label className={`flex items-center justify-between gap-3 text-[13px] ${disabled ? 'opacity-70' : 'cursor-pointer'}`}>
            <span>
                {label}
                {hint && <span className="block text-[11px] text-faint">{hint}</span>}
            </span>
            <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} className="peer sr-only" />
            <span
                aria-hidden
                className="relative h-5 w-9 shrink-0 rounded-full bg-line-strong transition-colors peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4"
            />
        </label>
    );
}
