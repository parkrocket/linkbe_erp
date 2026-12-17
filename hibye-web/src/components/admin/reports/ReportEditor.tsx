'use client';

import { ArrowLeft, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button } from '@/components/ui/Button';
import { useCanEdit } from '@/components/ui/CanEdit';
import { ErrorState } from '@/components/ui/ErrorState';
import { confirmDelete, toast } from '@/components/ui/Feedback';
import { FIELD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, ApiError } from '@/lib/api';
import type { InquiryCheck } from '@/lib/homepage';
import { dDay } from '@/lib/recruit';
import {
    emptyDraft,
    emptyItem,
    maskEmail,
    maskPhone,
    mmdd,
    mmddTime,
    PRIORITIES,
    REPORT_STEPS,
    reportErrorText,
    type DraftItem,
    type ReportDetail,
    type ReportDraft,
    type ReportStatus,
} from '@/lib/report';

type User = { mb_no: number; user_name: string };
type Form = { status: ReportStatus; assignee: number | null; reviewer: number | null; company: string; memo: string; draft: ReportDraft };
const CARD = 'rounded-(--radius-card) bg-white p-5 lg:p-6';
const CELL = 'w-full rounded-lg border border-line bg-white px-2.5 py-2 text-[13px] focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft';
const SHOW_ROWS = 3; // 시안: 수정안 3줄 + '나머지 N개'
const CODE_TABS = [
    { key: 'jsonld', label: 'JSON-LD' },
    { key: 'faq', label: 'FAQ' },
    { key: 'robots', label: 'robots.txt' },
    { key: 'llms', label: 'llms.txt' },
] as const;
type CodeTab = (typeof CODE_TABS)[number]['key'] | 'copy';

const toForm = (r: ReportDetail): Form => ({ status: r.status, assignee: r.assignee, reviewer: r.reviewer, company: r.company ?? '', memo: r.memo ?? '', draft: r.draft ?? emptyDraft() });

export function ReportEditorLoader({ id, today }: { id: number; today: string }) {
    const { state, reload } = useApiData<{ report: ReportDetail }>(`/api/admin/reports/${id}`, undefined, 'GET');
    if (state.status === 'loading') return <Skeleton className="h-96 w-full" />;
    if (state.status === 'error') return <ErrorState onRetry={reload} />;
    return <ReportEditor key={state.data.report.updated_at} report={state.data.report} today={today} />;
}

// 개선안 리포트 작성(피그마 '관리자PC_15-5') — 단계 칩, 무료 진단 결과·다시 진단, 항목별 수정안, 코드·개선 문안, 오른쪽 고객·진행·상담·메모
function ReportEditor({ report, today }: { report: ReportDetail; today: string }) {
    const canEdit = useCanEdit();
    const router = useRouter();
    const [r, setR] = useState(report);
    const [form, setForm] = useState<Form>(() => toForm(report));
    const [saved, setSaved] = useState(() => JSON.stringify(toForm(report)));
    const [users, setUsers] = useState<User[]>([]);
    const [busy, setBusy] = useState<'' | 'save' | 'diagnose' | 'send'>('');
    const [error, setError] = useState('');
    const [allRows, setAllRows] = useState(false);
    const [codeTab, setCodeTab] = useState<CodeTab>('jsonld');
    const [reveal, setReveal] = useState(false);
    const dirty = JSON.stringify(form) !== saved;

    useEffect(() => {
        apiFetch<{ users: User[] }>('/api/admin/reports/assignees')
            .then(x => setUsers(x.users))
            .catch(() => setUsers([]));
    }, []);
    // 저장 안 한 채 창을 닫으면 브라우저 확인
    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => e.preventDefault();
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }));
    const setDraft = (patch: Partial<ReportDraft>) => setForm(f => ({ ...f, draft: { ...f.draft, ...patch } }));
    const setItem = (i: number, patch: Partial<DraftItem>) => setDraft({ items: form.draft.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });

    const save = async () => {
        setBusy('save');
        setError('');
        try {
            const res = await apiFetch<{ updatedAt: string }>(`/api/admin/reports/${r.id}`, {
                method: 'POST',
                body: { ...form, company: form.company, updatedAt: r.updated_at },
            });
            setR(x => ({ ...x, ...form, updated_at: res.updatedAt }));
            setSaved(JSON.stringify(form));
            toast('저장했어요.');
            router.refresh(); // 사이드바 접수 배지
        } catch (e) {
            setError(reportErrorText(e instanceof ApiError ? e.reason : undefined));
        }
        setBusy('');
    };

    // 다시 진단 — 지금 사이트를 새로 점검. 이미 고친 수정안이 있으면 덮어쓸지 물음
    // auto: 초안이 없는 리포트를 열었을 때 화면이 알아서 — 확인 없이
    const diagnose = async (auto = false) => {
        if (!auto && dirty && !(await confirmDelete({ title: '저장하지 않은 내용이 있어요. 다시 진단할까요?', note: '진단 뒤 화면을 새로 불러와 저장 안 한 내용은 사라져요.', okLabel: '다시 진단', tone: 'primary' }))) return;
        const hasItems = form.draft.items.length > 0;
        const replace = auto || !hasItems || (await confirmDelete({ title: '수정안도 새 진단으로 다시 만들까요?', note: '취소하면 진단 결과만 바꾸고 지금 수정안은 그대로 둬요.', okLabel: '다시 만들기', tone: 'primary' }));
        setBusy('diagnose');
        setError('');
        try {
            const res = await apiFetch<{ check: InquiryCheck; draft: ReportDraft; status: ReportStatus; updatedAt: string }>(`/api/admin/reports/${r.id}/diagnose`, {
                method: 'POST',
                body: { keepDraft: !replace },
            });
            const next = { ...r, check: res.check, draft: res.draft, status: res.status, updated_at: res.updatedAt };
            setR(next);
            const f = { ...toForm(next), assignee: form.assignee, reviewer: form.reviewer };
            setForm(f);
            setSaved(JSON.stringify(toForm(next)));
            toast(auto ? '진단 결과로 수정안 초안을 채웠어요.' : '다시 진단했어요.');
            router.refresh();
        } catch (e) {
            setError(reportErrorText(e instanceof ApiError ? e.reason : undefined));
        }
        setBusy('');
    };

    // 초안이 아직 없으면(신청 직후 자동 초안이 실패했거나 예전 신청) 열자마자 한 번 진단해 채움
    const autoRan = useRef(false);
    useEffect(() => {
        if (autoRan.current || report.draft || !canEdit) return;
        autoRan.current = true;
        void diagnose(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- 화면을 열 때 한 번만
    }, []);

    // PDF 미리보기 — 고객이 받을 화면(linkbe.kr/report/<토큰>)을 새 창으로. 팝업 차단을 피하려고 창을 먼저 열고 주소를 넣음
    const preview = async () => {
        const w = window.open('about:blank', '_blank');
        setError('');
        try {
            const res = await apiFetch<{ url: string }>(`/api/admin/reports/${r.id}/preview`, { method: 'POST' });
            if (w) {
                w.opener = null;
                w.location.href = res.url;
            } else window.location.href = res.url;
        } catch (e) {
            w?.close();
            setError(reportErrorText(e instanceof ApiError ? e.reason : undefined));
        }
    };

    // 고객에게 발송 — 신청 때 적은 메일로 보기 링크(메일 시안 Mail 20). 저장된 내용 그대로
    const send = async () => {
        const again = Boolean(r.sent_at);
        const ok = await confirmDelete({
            title: again ? '리포트를 다시 보낼까요?' : '고객에게 리포트를 보낼까요?',
            item: r.email,
            note: '메일의 리포트 보기 링크로 지금 저장된 내용을 볼 수 있어요. 보낸 뒤 고친 내용도 같은 링크에 바로 반영돼요.',
            okLabel: again ? '다시 발송' : '발송',
            tone: 'primary',
        });
        if (!ok) return;
        setBusy('send');
        setError('');
        try {
            const res = await apiFetch<{ status: ReportStatus; sentAt: string; updatedAt: string }>(`/api/admin/reports/${r.id}/send`, { method: 'POST', body: { updatedAt: r.updated_at } });
            const next = { ...r, status: res.status, sent_at: res.sentAt, updated_at: res.updatedAt };
            setR(next);
            setForm(f => ({ ...f, status: res.status }));
            setSaved(JSON.stringify({ ...form, status: res.status }));
            toast('리포트를 보냈어요.');
            router.refresh();
        } catch (e) {
            setError(reportErrorText(e instanceof ApiError ? e.reason : undefined));
        }
        setBusy('');
    };

    const d = dDay(r.deadline, today);
    const late = !['sent', 'consulted'].includes(form.status) && d <= 1;
    const deadlineText = `${mmdd(r.deadline)} (${d >= 0 ? `D-${d}` : `D+${-d}`})`;
    const stepIndex = REPORT_STEPS.findIndex(s => s.status === form.status);
    const items = form.draft.items;
    const shownItems = allRows ? items : items.slice(0, SHOW_ROWS);
    const c = r.check;

    // 모바일에서 바로 저장(상태·담당자만) — PC에서 고치던 다른 칸은 그대로 둠
    const quickSave = async (patch: Partial<Pick<Form, 'status' | 'assignee'>>) => {
        setBusy('save');
        setError('');
        try {
            const res = await apiFetch<{ updatedAt: string }>(`/api/admin/reports/${r.id}`, { method: 'POST', body: { ...patch, updatedAt: r.updated_at } });
            setR(x => ({ ...x, ...patch, updated_at: res.updatedAt, assignee_name: 'assignee' in patch ? (users.find(u => u.mb_no === patch.assignee)?.user_name ?? null) : x.assignee_name }));
            setForm(f => ({ ...f, ...patch }));
            setSaved(prev => JSON.stringify({ ...JSON.parse(prev), ...patch }));
            toast('저장했어요.');
            router.refresh();
        } catch (e) {
            setError(reportErrorText(e instanceof ApiError ? e.reason : undefined));
        }
        setBusy('');
    };

    return (
        <>
            <MobileReport r={r} form={form} users={users} late={late} deadlineText={deadlineText} canEdit={canEdit} busy={busy !== ''} error={error} onSave={quickSave} />
        <div className="hidden flex-col gap-4 lg:flex lg:gap-5">
            <Link href="/admin/reports" className="inline-flex items-center gap-1 self-start text-[13px] text-muted hover:text-ink">
                <ArrowLeft aria-hidden className="size-3.5" />
                개선안 리포트
            </Link>
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                    <h1 className="text-2xl font-bold tracking-tight break-all lg:text-[28px]">
                        {r.code} · {r.host}
                    </h1>
                    <p className="mt-1.5 text-sm text-muted">
                        {[r.company, r.name].filter(Boolean).join(' · ')} · 신청 {mmdd(r.created_at)} · 발송 마감 {deadlineText}
                    </p>
                </div>
                {/* 시안: PDF 미리보기 · 고객에게 발송. 저장 안 한 내용이 있으면 저장 버튼이 앞에 나오고 두 버튼은 저장 뒤에(보내는 내용 = 저장된 내용) */}
                <div className="flex flex-wrap gap-2">
                    {canEdit && dirty && (
                        <Button variant="secondary" onClick={save} disabled={busy !== ''}>
                            {busy === 'save' ? '저장 중…' : '저장'}
                        </Button>
                    )}
                    <Button variant="secondary" onClick={preview} disabled={dirty || busy !== '' || !items.length} title={dirty ? '저장한 뒤 볼 수 있어요' : undefined}>
                        PDF 미리보기
                    </Button>
                    {canEdit && (
                        <Button onClick={send} disabled={dirty || busy !== '' || !items.length} title={dirty ? '저장한 뒤 보낼 수 있어요' : undefined}>
                            {busy === 'send' ? '보내는 중…' : r.sent_at ? '다시 발송' : '고객에게 발송'}
                        </Button>
                    )}
                </div>
            </div>

            {/* 단계 — 누르면 그 단계로(저장해야 반영) */}
            <ol aria-label="진행 단계" className="flex flex-wrap items-center gap-2">
                {REPORT_STEPS.map((s, i) => (
                    <li key={s.status} className="flex items-center gap-2">
                        {i > 0 && <span aria-hidden className="h-px w-3 bg-line-strong" />}
                        <button
                            type="button"
                            disabled={!canEdit}
                            aria-current={i === stepIndex ? 'step' : undefined}
                            onClick={() => set('status', s.status)}
                            className={`rounded-full border px-3 py-1.5 text-xs font-semibold disabled:cursor-default ${
                                i === stepIndex ? 'border-primary bg-primary text-white' : i < stepIndex ? 'border-primary-soft bg-primary-soft text-primary' : 'border-line-strong bg-white text-muted hover:bg-surface'
                            }`}
                        >
                            {i + 1}. {s.label}
                        </button>
                    </li>
                ))}
            </ol>

            {error && (
                <p role="alert" className="rounded-lg bg-rejected-bg px-3 py-2.5 text-sm text-rejected-fg">
                    {error}
                </p>
            )}

            <div className="grid items-start gap-4 lg:gap-5 xl:grid-cols-[minmax(0,1fr)_26.25rem]">
                <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
                    {/* 무료 진단 결과 */}
                    <section className={CARD} aria-labelledby="rp-check">
                        <div className="flex items-center justify-between gap-2">
                            <h2 id="rp-check" className="text-lg font-bold">
                                무료 진단 결과 {c?.via === '다시 진단' ? '(다시 진단)' : '(자동 불러옴)'}
                            </h2>
                            {canEdit && (
                                <button type="button" onClick={() => diagnose()} disabled={busy !== ''} className="text-[13px] font-semibold text-primary hover:underline disabled:opacity-50">
                                    {busy === 'diagnose' ? '진단 중… (최대 40초)' : '다시 진단'}
                                </button>
                            )}
                        </div>
                        {c ? (
                            <>
                                <div className="mt-4 flex flex-wrap gap-2">
                                    <Score label="종합" value={`${c.grade} · ${c.total}`} tone={tone(c.total)} />
                                    {(['seo', 'aeo', 'geo', 'entity'] as const).map(k =>
                                        c.scores[k] === null ? null : <Score key={k} label={k === 'entity' ? '엔티티' : k.toUpperCase()} value={String(c.scores[k])} tone={tone(c.scores[k])} />,
                                    )}
                                    <Score label="스크립트" value={c.blocking ? `문제 ${c.blocking}` : '양호'} tone={c.blocking ? 'text-rejected-fg' : 'text-approved-fg'} />
                                </div>
                                {c.checkedAt && <p className="mt-3 text-xs text-faint">{mmddTime(c.checkedAt)} 진단 · {c.via ?? ''}</p>}
                            </>
                        ) : (
                            <p className="mt-3 text-sm text-muted">신청 때 함께 온 진단 결과가 없어요. &apos;다시 진단&apos;을 누르면 사이트를 점검하고 수정안 초안을 만들어요.</p>
                        )}
                    </section>

                    {/* 항목별 수정안 */}
                    <section className={CARD} aria-labelledby="rp-items">
                        <div className="flex items-center justify-between gap-2">
                            <h2 id="rp-items" className="text-lg font-bold">
                                항목별 수정안 {items.length}개
                            </h2>
                            {canEdit && (
                                <button type="button" onClick={() => (setDraft({ items: [...items, emptyItem()] }), setAllRows(true))} className="text-[13px] font-semibold text-primary hover:underline">
                                    + 항목 추가
                                </button>
                            )}
                        </div>
                        {items.length === 0 ? (
                            <p className="mt-3 text-sm text-muted">{busy === 'diagnose' ? '사이트를 진단해 수정안 초안을 만드는 중이에요… (최대 40초)' : '아직 수정안이 없어요. 위의 다시 진단을 누르면 만들어요.'}</p>
                        ) : (
                            <div className="mt-4 overflow-x-auto">
                                <table className="w-full min-w-[60rem] text-[13px]">
                                    <thead className="text-left text-xs text-muted [&_th]:bg-surface [&_th]:px-2.5 [&_th]:py-2.5 [&_th]:font-medium [&_th:first-child]:rounded-l-lg [&_th:last-child]:rounded-r-lg">
                                        <tr>
                                            <th className="w-[5.5rem]">우선순위</th>
                                            <th className="w-[5.5rem]">페이지</th>
                                            <th className="w-[10.5rem]">항목</th>
                                            <th>수정안</th>
                                            <th className="w-[4.5rem]">난이도</th>
                                            <th className="w-[6.5rem]">담당</th>
                                            <th className="w-[5.5rem]">효과</th>
                                            <th className="w-9">
                                                <span className="sr-only">삭제</span>
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="[&_td]:px-1 [&_td]:py-3 [&_td]:align-top [&_tr]:border-b [&_tr]:border-line">
                                        {shownItems.map((it, i) => (
                                            <tr key={i}>
                                                <td>
                                                    <select aria-label="우선순위" disabled={!canEdit} className={`${CELL} ${it.priority === '긴급' ? 'text-rejected-fg' : ''}`} value={it.priority} onChange={e => setItem(i, { priority: e.target.value as DraftItem['priority'] })}>
                                                        {PRIORITIES.map(p => (
                                                            <option key={p}>{p}</option>
                                                        ))}
                                                    </select>
                                                </td>
                                                <td>
                                                    <input aria-label="페이지" readOnly={!canEdit} className={CELL} value={it.page} maxLength={100} onChange={e => setItem(i, { page: e.target.value })} />
                                                </td>
                                                <td>
                                                    <input aria-label="항목" readOnly={!canEdit} className={CELL} value={it.label} maxLength={100} onChange={e => setItem(i, { label: e.target.value })} />
                                                </td>
                                                <td>
                                                    <textarea aria-label="수정안" readOnly={!canEdit} rows={2} className={`${CELL} field-sizing-content resize-none`} value={it.fix} maxLength={1000} onChange={e => setItem(i, { fix: e.target.value })} />
                                                    {it.now && <p className="mt-1 px-1 text-xs text-faint">지금: {it.now}</p>}
                                                </td>
                                                <td>
                                                    <input aria-label="난이도" readOnly={!canEdit} className={CELL} value={it.difficulty} maxLength={20} onChange={e => setItem(i, { difficulty: e.target.value })} />
                                                </td>
                                                <td>
                                                    <input aria-label="담당" readOnly={!canEdit} className={CELL} value={it.owner} maxLength={40} onChange={e => setItem(i, { owner: e.target.value })} />
                                                </td>
                                                <td>
                                                    <input aria-label="효과" readOnly={!canEdit} className={CELL} value={it.effect} maxLength={40} onChange={e => setItem(i, { effect: e.target.value })} />
                                                </td>
                                                <td>
                                                    {canEdit && (
                                                        <button type="button" aria-label={`${it.label || '항목'} 삭제`} onClick={() => setDraft({ items: items.filter((_, j) => j !== i) })} className="mt-1.5 rounded p-1 text-faint hover:bg-surface hover:text-rejected-fg">
                                                            <Trash2 aria-hidden className="size-4" />
                                                        </button>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        {items.length > SHOW_ROWS && (
                            <button type="button" onClick={() => setAllRows(v => !v)} className="mt-3 text-xs text-muted hover:text-ink">
                                {allRows ? '접기' : `+ 나머지 ${items.length - SHOW_ROWS}개 · 무료 진단 결과에서 자동으로 채운 뒤 다듬어요`}
                            </button>
                        )}
                    </section>

                    {/* 한 장 요약(PDF 2쪽) — 진단이 자동으로 채우고 담당자가 다듬음 */}
                    <section className={CARD} aria-labelledby="rp-summary">
                        <h2 id="rp-summary" className="text-lg font-bold">
                            한 장 요약 <span className="text-sm font-normal text-muted">리포트 2쪽</span>
                        </h2>
                        <div className="mt-4 grid gap-3 md:grid-cols-3">
                            {(
                                [
                                    ['good', '지금 잘하는 것', 'text-approved-fg'],
                                    ['leak', '지금 새는 곳', 'text-rejected-fg'],
                                    ['risk', '그대로 두면', 'text-pending-fg'],
                                ] as const
                            ).map(([k, label, color]) => (
                                <label key={k} className="flex flex-col gap-1.5 text-[13px]">
                                    <span className={`font-semibold ${color}`}>{label}</span>
                                    <textarea
                                        readOnly={!canEdit}
                                        rows={3}
                                        maxLength={500}
                                        className={`${CELL} field-sizing-content min-h-20 resize-none`}
                                        value={form.draft.summary?.[k] ?? ''}
                                        onChange={e => setDraft({ summary: { good: '', leak: '', risk: '', ...form.draft.summary, [k]: e.target.value } })}
                                    />
                                </label>
                            ))}
                        </div>
                    </section>

                    {/* 코드 · 개선 문안 */}
                    <section className={CARD} aria-labelledby="rp-code">
                        <h2 id="rp-code" className="text-lg font-bold">
                            코드 · 개선 문안
                        </h2>
                        <div role="tablist" aria-label="코드 종류" className="mt-4 flex flex-wrap gap-2">
                            {[...CODE_TABS, { key: 'copy' as const, label: `문안 ${form.draft.copy.length}개` }].map(t => (
                                <button
                                    key={t.key}
                                    type="button"
                                    role="tab"
                                    aria-selected={codeTab === t.key}
                                    onClick={() => setCodeTab(t.key)}
                                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${codeTab === t.key ? 'bg-ink text-white' : 'bg-surface text-ink hover:bg-line'}`}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>
                        {codeTab === 'copy' ? (
                            <div className="mt-3 flex flex-col gap-3">
                                {form.draft.copy.map((row, i) => (
                                    <div key={i} className="grid gap-2 rounded-xl bg-surface p-3 sm:grid-cols-[8rem_1fr_1fr_auto]">
                                        <input aria-label="문안 위치" readOnly={!canEdit} className={CELL} value={row.label} maxLength={60} onChange={e => setDraft({ copy: form.draft.copy.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                                        <textarea aria-label="지금 문안" readOnly={!canEdit} rows={2} className={`${CELL} field-sizing-content resize-none text-muted`} value={row.now} maxLength={500} onChange={e => setDraft({ copy: form.draft.copy.map((x, j) => (j === i ? { ...x, now: e.target.value } : x)) })} />
                                        <textarea aria-label="바꿀 문안" readOnly={!canEdit} rows={2} className={`${CELL} field-sizing-content resize-none`} value={row.next} maxLength={500} onChange={e => setDraft({ copy: form.draft.copy.map((x, j) => (j === i ? { ...x, next: e.target.value } : x)) })} />
                                        {canEdit && (
                                            <button type="button" aria-label="문안 삭제" onClick={() => setDraft({ copy: form.draft.copy.filter((_, j) => j !== i) })} className="self-start rounded p-1.5 text-faint hover:bg-white hover:text-rejected-fg">
                                                <Trash2 aria-hidden className="size-4" />
                                            </button>
                                        )}
                                    </div>
                                ))}
                                {canEdit && form.draft.copy.length < 12 && (
                                    <button type="button" onClick={() => setDraft({ copy: [...form.draft.copy, { label: '', now: '', next: '' }] })} className="self-start text-[13px] font-semibold text-primary hover:underline">
                                        + 문안 추가
                                    </button>
                                )}
                            </div>
                        ) : (
                            <textarea
                                aria-label={`${CODE_TABS.find(t => t.key === codeTab)?.label} 코드`}
                                readOnly={!canEdit}
                                spellCheck={false}
                                rows={1}
                                className="mt-3 field-sizing-content max-h-[28rem] min-h-11 w-full resize-none rounded-xl bg-[#1c1a3f] px-4 py-3 font-mono text-xs leading-relaxed text-white focus-visible:outline-2 focus-visible:outline-primary"
                                value={form.draft.code[codeTab]}
                                onChange={e => setDraft({ code: { ...form.draft.code, [codeTab]: e.target.value } })}
                            />
                        )}
                        <p className="mt-3 text-xs text-pending-fg">자동으로 만든 초안이에요. 사실(주소 · 전화 · 자격)을 확인한 뒤 검수 완료로 바꿔 주세요.</p>
                    </section>
                </div>

                {/* 오른쪽 */}
                <div className="flex flex-col gap-4 lg:gap-5">
                    <section className={CARD} aria-labelledby="rp-customer">
                        <h2 id="rp-customer" className="text-lg font-bold">
                            고객 · 신청
                        </h2>
                        <dl className="mt-4 flex flex-col gap-3 text-[13px]">
                            <Row label="회사">
                                <input aria-label="회사" readOnly={!canEdit} placeholder="회사명" className="w-44 rounded-lg border border-transparent px-2.5 py-1 text-right text-[13px] font-semibold hover:border-line focus-visible:border-primary focus-visible:outline-none" value={form.company} maxLength={100} onChange={e => set('company', e.target.value)} />
                            </Row>
                            <Row label="담당">
                                {r.name} · {reveal ? r.phone : maskPhone(r.phone)}
                            </Row>
                            <Row label="이메일">{reveal ? r.email : maskEmail(r.email)}</Row>
                            <Row label="사이트">
                                <a href={r.site_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                                    {r.host}
                                </a>
                            </Row>
                            <Row label="신청 구분">무료 신청 · 마케팅 {r.marketing ? '동의' : '미동의'}</Row>
                        </dl>
                        <button type="button" onClick={() => setReveal(v => !v)} className="mt-3 text-xs text-muted hover:text-ink">
                            {reveal ? '연락처 가리기' : '연락처 전체 보기'}
                        </button>
                    </section>

                    <section className={CARD} aria-labelledby="rp-progress">
                        <h2 id="rp-progress" className="text-lg font-bold">
                            진행
                        </h2>
                        <dl className="mt-4 flex flex-col gap-3 text-[13px]">
                            <Row label="담당자">
                                <UserSelect label="담당자" users={users} value={form.assignee} disabled={!canEdit} onChange={v => set('assignee', v)} />
                            </Row>
                            <Row label="발송 마감">
                                <span className={late ? 'text-rejected-fg' : ''}>{deadlineText}</span>
                            </Row>
                            <Row label="검수자">
                                <UserSelect label="검수자" users={users} value={form.reviewer} disabled={!canEdit} onChange={v => set('reviewer', v)} />
                            </Row>
                            {r.sent_at && <Row label="발송">{mmddTime(r.sent_at)}</Row>}
                        </dl>
                    </section>

                    <section className={CARD} aria-labelledby="rp-consult">
                        <h2 id="rp-consult" className="text-lg font-bold">
                            상담 연결
                        </h2>
                        <dl className="mt-4 flex flex-col gap-3 text-[13px]">
                            <Row label="일정">{r.consulted_at ? `${mmddTime(r.consulted_at)} 완료` : '고객 선택 대기'}</Row>
                        </dl>
                        <p className="mt-3 text-xs text-muted">상담을 원하면 고객이 발송 메일의 [프로젝트 상담 신청]으로 남겨요.</p>
                    </section>

                    <section className={CARD} aria-labelledby="rp-memo">
                        <h2 id="rp-memo" className="text-lg font-bold">
                            메모
                        </h2>
                        <textarea aria-labelledby="rp-memo" readOnly={!canEdit} rows={4} maxLength={5000} placeholder="내부 메모를 남겨 주세요" className={`${FIELD} mt-4 w-full resize-y`} value={form.memo} onChange={e => set('memo', e.target.value)} />
                    </section>
                </div>
            </div>
        </div>
        </>
    );
}

// 모바일 상세(시안 관리자모바일 — 개선안 리포트 상세): 상태 확인·담당자 지정만. 작성·검수·발송은 PC
function MobileReport({
    r,
    form,
    users,
    late,
    deadlineText,
    canEdit,
    busy,
    error,
    onSave,
}: {
    r: ReportDetail;
    form: Form;
    users: User[];
    late: boolean;
    deadlineText: string;
    canEdit: boolean;
    busy: boolean;
    error: string;
    onSave: (patch: Partial<Pick<Form, 'status' | 'assignee'>>) => void;
}) {
    const [picking, setPicking] = useState(false);
    const current = REPORT_STEPS.findIndex(s => s.status === form.status);
    const openAssignee = () => {
        const el = document.getElementById('rpm-assignee') as HTMLSelectElement | null;
        el?.focus();
        try {
            el?.showPicker();
        } catch {
            // 지원하지 않으면 초점만
        }
    };
    const CARD_M = 'rounded-(--radius-card) bg-white p-4';
    return (
        <div className="flex flex-col gap-3 lg:hidden">
            {/* 담당자 지정 — 선택 칸 목록을 바로 엶(못 여는 브라우저면 선택 칸으로 이동) */}
            <Link href="/admin/reports" className="inline-flex items-center gap-1.5 self-start text-lg font-bold">
                <ArrowLeft aria-hidden className="size-5" />
                {r.code}
            </Link>
            {error && (
                <p role="alert" className="rounded-lg bg-rejected-bg px-3 py-2.5 text-sm text-rejected-fg">
                    {error}
                </p>
            )}
            <section className={CARD_M}>
                <h2 className="text-lg font-bold break-all">{r.host}</h2>
                <dl className="mt-3 flex flex-col gap-2.5 text-[13px]">
                    <Row label="고객">{[r.company, r.name].filter(Boolean).join(' · ')}</Row>
                    <Row label="신청 구분">무료 신청 · 마케팅 {r.marketing ? '동의' : '미동의'}</Row>
                    <Row label="발송 마감">
                        <span className={late ? 'text-rejected-fg' : ''}>{deadlineText}</span>
                    </Row>
                    <Row label="담당자">
                        <UserSelect id="rpm-assignee" label="담당자" users={users} value={form.assignee} disabled={!canEdit || busy} onChange={v => onSave({ assignee: v })} />
                    </Row>
                </dl>
            </section>
            <section className={CARD_M} aria-labelledby="rpm-status">
                <h2 id="rpm-status" className="text-[13px] font-semibold text-muted">
                    진행 상태
                </h2>
                <ol className="mt-3 flex flex-col gap-2.5">
                    {REPORT_STEPS.map((s, i) => {
                        const done = i <= current;
                        const dot = <span aria-hidden className={`size-3 shrink-0 rounded-full ${done ? 'bg-primary' : 'border-[1.5px] border-line-strong'}`} />;
                        const body = (
                            <>
                                {dot}
                                <span className={done ? 'font-semibold' : 'text-muted'}>{s.label}</span>
                                {i === current && <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">진행 중</span>}
                            </>
                        );
                        return (
                            <li key={s.status}>
                                {picking ? (
                                    <button
                                        type="button"
                                        disabled={busy}
                                        aria-current={i === current ? 'step' : undefined}
                                        onClick={() => (setPicking(false), i !== current && onSave({ status: s.status }))}
                                        className="flex w-full items-center gap-2.5 rounded-lg px-1 py-1 text-left text-sm hover:bg-surface"
                                    >
                                        {body}
                                    </button>
                                ) : (
                                    <span aria-current={i === current ? 'step' : undefined} className="flex items-center gap-2.5 px-1 py-1 text-sm">
                                        {body}
                                    </span>
                                )}
                            </li>
                        );
                    })}
                </ol>
                {picking && <p className="mt-2 text-xs text-muted">바꿀 단계를 눌러 주세요.</p>}
            </section>
            <section className={CARD_M} aria-labelledby="rpm-consult">
                <h2 id="rpm-consult" className="text-[13px] font-semibold text-muted">
                    상담 연결
                </h2>
                <dl className="mt-3 flex flex-col gap-2.5 text-[13px]">
                    <Row label="일정">{r.consulted_at ? `${mmddTime(r.consulted_at)} 완료` : '고객 선택 대기'}</Row>
                </dl>
            </section>
            <p className="px-1 text-xs text-muted">리포트 작성 · 검수 · 발송은 PC에서 해요. 모바일에서는 상태 확인과 담당자 지정만 할 수 있어요.</p>
            {canEdit && (
                <div className="grid grid-cols-2 gap-2">
                    <Button variant="secondary" disabled={busy} onClick={() => setPicking(v => !v)}>
                        {picking ? '취소' : '상태 바꾸기'}
                    </Button>
                    <Button disabled={busy} onClick={openAssignee}>
                        담당자 지정
                    </Button>
                </div>
            )}
        </div>
    );
}

const tone = (n: number | null) => (n === null ? '' : n >= 70 ? 'text-approved-fg' : n >= 50 ? 'text-pending-fg' : 'text-rejected-fg');

function Score({ label, value, tone }: { label: string; value: string; tone: string }) {
    return (
        <div className="min-w-[3.25rem] rounded-xl bg-surface px-3.5 py-2.5">
            <p className="text-[11px] text-muted">{label}</p>
            <p className={`text-base font-bold tabular-nums ${tone}`}>{value}</p>
        </div>
    );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <dt className="shrink-0 text-muted">{label}</dt>
            <dd className="min-w-0 text-right font-semibold break-all">{children}</dd>
        </div>
    );
}

function UserSelect({ id, label, users, value, disabled, onChange }: { id?: string; label: string; users: User[]; value: number | null; disabled: boolean; onChange: (v: number | null) => void }) {
    return (
        <select id={id} aria-label={label} disabled={disabled} className="rounded-lg border-0 bg-transparent py-0.5 text-right text-[13px] font-semibold text-primary" value={value ?? ''} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}>
            <option value="">미배정</option>
            {users.map(u => (
                <option key={u.mb_no} value={u.mb_no}>
                    {u.user_name}
                </option>
            ))}
        </select>
    );
}
