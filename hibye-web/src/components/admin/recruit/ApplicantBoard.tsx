'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Badge } from '@/components/ui/Badge';
import { buttonClass } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { FIELD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, ApiError } from '@/lib/api';
import { timeLabel } from '@/lib/notifications';
import { JOB_STATUS_LABEL, JOB_STATUS_TONE, MAIL_STAGES, periodLabel, recruitErrorText, STAGE_LABEL, STAGE_TONE, STAGES, stageMailText, type ApplicantCard, type Job, type Stage } from '@/lib/recruit';
import { Modal } from '@/components/leave/Modal';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/Feedback';
import { useCanEdit } from '@/components/ui/CanEdit';
import { ApplicantPanel } from './ApplicantPanel';

// 지원자 관리(피그마 '관리자PC_45') — 공고 고르기, 단계 칸 5개(끌어 옮기기 + 카드의 '단계' 선택), 카드를 누르면 오른쪽 상세
// jobId 'pool' = 인재풀(linkbe.kr 인재풀 등록 — 공고 없음)
export function ApplicantBoard({ jobId }: { jobId: number | 'pool' | null }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const jobs = useApiData<{ jobs: Job[] }>('/api/admin/recruit/jobs', undefined, 'GET');
    const list = jobs.state.status === 'ok' ? jobs.state.data.jobs.filter(j => j.status !== 'draft') : null;
    // 주소에 공고가 없으면 첫 공고(모집 중 우선 — 목록이 순서대로라 모집 중이 위에 있지 않을 수 있어 직접 고름)
    const pool = jobId === 'pool';
    const current = list && !pool ? (list.find(j => j.id === jobId) ?? list.find(j => j.status === 'open') ?? list[0] ?? null) : null;
    const router = useRouter();

    return (
        <div className="flex flex-col gap-4 lg:gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">지원자 관리</h1>
                    <p className="mt-1.5 text-sm text-muted">공고별 지원자와 전형 단계를 관리해요.</p>
                </div>
                <div className="flex gap-2">
                    <Link href="/admin/recruit" className={buttonClass('secondary')}>
                        공고 관리
                    </Link>
                    {canEdit && (
                    <Link href="/admin/recruit/new" className={buttonClass('primary', 'bg-ink! hover:bg-ink/85!')}>
                        채용공고 등록
                    </Link>
                    )}
                </div>
            </div>
            {jobs.state.status === 'loading' && <Skeleton className="h-64 w-full" />}
            {jobs.state.status === 'error' && <ErrorState onRetry={jobs.reload} />}
            {list && (
                <>
                    <div className="flex flex-wrap items-center gap-2">
                        <select aria-label="공고" className={`${FIELD} max-w-full font-semibold`} value={current?.id ?? 'pool'} onChange={e => router.replace(`/admin/recruit/applicants?job=${e.target.value}`)}>
                            {list.map(j => (
                                <option key={j.id} value={j.id}>
                                    공고: {j.title} ({JOB_STATUS_LABEL[j.status]})
                                </option>
                            ))}
                            <option value="pool">인재풀 (공고 없이 등록)</option>
                        </select>
                        {current && (
                            <Badge tone={JOB_STATUS_TONE[current.status]}>
                                {JOB_STATUS_LABEL[current.status]} · {periodLabel(current)}
                            </Badge>
                        )}
                    </div>
                    {/* 공고를 바꾸면 칸 상태를 새로 */}
                    {current ? (
                        <Board key={current.id} jobId={current.id} jobTitle={current.title} onChanged={() => (jobs.refresh(), router.refresh())} />
                    ) : (
                        <Board key="pool" jobId="pool" jobTitle="인재풀" onChanged={() => (jobs.refresh(), router.refresh())} />
                    )}
                </>
            )}
        </div>
    );
}

function Board({ jobId, jobTitle, onChanged }: { jobId: number | 'pool'; jobTitle: string; onChanged: () => void }) {
    const { state, reload, refresh } = useApiData<{ applicants: ApplicantCard[] }>(`/api/admin/recruit/jobs/${jobId}/applicants`, undefined, 'GET');
    // 옮기는 중인 카드는 서버 응답 전에 먼저 옮겨 보여 줌(실패하면 되돌림)
    const [moved, setMoved] = useState<Record<number, Stage>>({});
    const [dragId, setDragId] = useState<number | null>(null);
    const [over, setOver] = useState<Stage | null>(null);
    const [opened, setOpened] = useState<number | null>(null);
    const [message, setMessage] = useState('');
    const [now] = useState(() => Date.now());
    // 면접·과제·합격·불합격으로 옮길 때는 안내 메일을 물어봄
    const [asking, setAsking] = useState<{ card: ApplicantCard; to: Stage } | null>(null);

    const cards = state.status === 'ok' ? state.data.applicants.map(a => ({ ...a, stage: moved[a.id] ?? a.stage })) : [];
    const move = async (a: ApplicantCard, to: Stage, mailText?: string) => {
        const from = state.status === 'ok' ? (state.data.applicants.find(x => x.id === a.id)?.stage ?? a.stage) : a.stage;
        if (from === to) return;
        setMessage('');
        setMoved(m => ({ ...m, [a.id]: to }));
        try {
            const r = await apiFetch<{ mailed: boolean | null }>(`/api/admin/recruit/applicants/${a.id}/stage`, { method: 'POST', body: { from, to, mailText } });
            if (r.mailed === true) toast('옮기고 안내 메일을 보냈어요');
            if (r.mailed === false) setMessage(`${a.name}님을 옮겼지만 안내 메일은 보내지 못했어요(이메일이 없거나 메일 오류). 직접 연락해 주세요.`);
            onChanged(); // 공고 목록 건수·사이드바 배지
        } catch (e) {
            setMessage(recruitErrorText(e instanceof ApiError ? e.reason : undefined));
        }
        refresh();
        setMoved(m => {
            const next = { ...m };
            delete next[a.id];
            return next;
        });
    };

    if (state.status === 'loading') return <Skeleton className="h-72 w-full" />;
    if (state.status === 'error') return <ErrorState onRetry={reload} />;

    return (
        <>
            {message && (
                <p role="alert" className="rounded-lg bg-rejected-bg px-3 py-2.5 text-sm text-rejected-fg">
                    {message}
                </p>
            )}
            <div className="grid gap-3 overflow-x-auto pb-1 md:grid-cols-5 lg:gap-4">
                {STAGES.map(stage => {
                    const inStage = cards.filter(c => c.stage === stage);
                    return (
                        <section
                            key={stage}
                            aria-label={STAGE_LABEL[stage]}
                            onDragOver={e => (e.preventDefault(), setOver(stage))}
                            onDragLeave={() => setOver(o => (o === stage ? null : o))}
                            onDrop={() => {
                                setOver(null);
                                const card = cards.find(c => c.id === dragId);
                                if (card && card.stage !== stage) {
                                    if (MAIL_STAGES.includes(stage)) setAsking({ card, to: stage });
                                    else void move(card, stage);
                                }
                                setDragId(null);
                            }}
                            className={`flex min-h-48 min-w-56 flex-col gap-2 rounded-(--radius-card) p-2.5 transition-colors ${over === stage ? 'bg-primary-soft' : 'bg-line/60'}`}
                        >
                            <h2 className="flex items-center gap-2 px-1.5 pt-1 pb-1 text-xs">
                                <Badge tone={STAGE_TONE[stage]}>● {STAGE_LABEL[stage]}</Badge>
                                <span className="tabular-nums text-muted">{inStage.length}</span>
                            </h2>
                            {inStage.length === 0 && <p className="rounded-xl border border-dashed border-line-strong px-3 py-5 text-center text-xs text-faint">카드를 끌어 놓으세요</p>}
                            {inStage.map(c => (
                                <article
                                    key={c.id}
                                    draggable
                                    onDragStart={() => setDragId(c.id)}
                                    onDragEnd={() => setDragId(null)}
                                    className={`rounded-xl bg-white p-3 shadow-sm ${dragId === c.id ? 'opacity-50' : ''} ${opened === c.id ? 'ring-2 ring-primary' : ''}`}
                                >
                                    <button type="button" onClick={() => setOpened(c.id)} className="flex w-full items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-primary">
                                        <span aria-hidden className="size-7 shrink-0 rounded-full bg-primary-soft" />
                                        <span className="min-w-0 truncate text-sm font-bold">{c.name}</span>
                                    </button>
                                    {c.careerNote && <p className="mt-1.5 line-clamp-2 text-xs text-muted">{c.careerNote}</p>}
                                    <div className="mt-2 flex items-center justify-between gap-2">
                                        <span className="flex items-center gap-1.5 text-[11px] text-faint">
                                            {c.fileCount > 0 && <span className="rounded bg-surface px-1.5 py-0.5 font-semibold text-ink">서류 {c.fileCount}</span>}
                                            {timeLabel(c.createdAt, now)}
                                        </span>
                                        {/* 키보드·휴대폰용 단계 바꾸기(끌어 옮기기와 같은 동작) */}
                                        <select
                                            aria-label={`${c.name} 단계 바꾸기`}
                                            value={c.stage}
                                            onChange={e => {
                                                const to = e.target.value as Stage;
                                                if (MAIL_STAGES.includes(to)) setAsking({ card: c, to });
                                                else void move(c, to);
                                            }}
                                            className="rounded-md border border-line bg-white px-1 py-0.5 text-[11px] text-muted"
                                        >
                                            {STAGES.map(s => (
                                                <option key={s} value={s}>
                                                    {STAGE_LABEL[s]}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </article>
                            ))}
                        </section>
                    );
                })}
            </div>
            <p className="rounded-(--radius-card) bg-white px-4 py-3 text-xs text-muted">
                카드를 다른 칸으로 끌거나 카드 아래 단계 선택으로 옮겨요. 결과 안내 메일은 메일 설정이 끝나면 함께 만들 수 있어요.
            </p>
            {opened !== null && (
                <ApplicantPanel
                    id={opened}
                    onClose={() => setOpened(null)}
                    onChanged={() => (refresh(), onChanged())}
                    onDeleted={() => (setOpened(null), refresh(), onChanged())}
                />
            )}
            {asking && (
                <StageMailDialog
                    name={asking.card.name}
                    to={asking.to}
                    initial={stageMailText(asking.to, asking.card.name, jobTitle)}
                    onCancel={() => setAsking(null)}
                    onConfirm={text => {
                        const { card, to } = asking;
                        setAsking(null);
                        void move(card, to, text);
                    }}
                />
            )}
        </>
    );
}

// 단계 옮기기 + 안내 메일(선택) — 문구는 고칠 수 있음, 끄면 옮기기만
function StageMailDialog({ name, to, initial, onCancel, onConfirm }: { name: string; to: Stage; initial: string; onCancel: () => void; onConfirm: (mailText: string | undefined) => void }) {
    const [send, setSend] = useState(true);
    const [text, setText] = useState(initial);
    return (
        <Modal open title={`${name}님을 ${STAGE_LABEL[to]}(으)로 옮길까요?`} onClose={onCancel}>
            <div className="flex flex-col gap-3">
                <label className="flex items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" checked={send} onChange={e => setSend(e.target.checked)} className="size-4 accent-primary" />
                    지원자에게 안내 메일 보내기
                </label>
                {send && (
                    <textarea aria-label="안내 메일 내용" rows={9} maxLength={3000} value={text} onChange={e => setText(e.target.value)} className={`${FIELD} resize-y text-[13px]`} />
                )}
                <div className="grid grid-cols-2 gap-2">
                    <Button variant="secondary" onClick={onCancel}>
                        취소
                    </Button>
                    <Button disabled={send && !text.trim()} onClick={() => onConfirm(send ? text : undefined)}>
                        {send ? '옮기고 메일 보내기' : '옮기기'}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
