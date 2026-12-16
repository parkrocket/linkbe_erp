'use client';

import { Paperclip } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Modal } from '@/components/leave/Modal';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { FIELD, PillTabs, TABLE_CARD, TBODY, THEAD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { CONTACT_METHOD_LABEL, INQUIRY_CATEGORY_LABEL, INQUIRY_KIND_LABEL, INQUIRY_STATUS_LABEL, type InquiryFile, type InquiryRow, type InquiryStatus } from '@/lib/homepage';
import { InquiryCheckPanel } from './InquiryCheckPanel';
import { useOpenParam } from './useOpenParam';
import { Pager } from './Pager';
import { useCanEdit } from '@/components/ui/CanEdit';
import { toast } from '@/components/ui/Feedback';
import { apiFetch, ApiError } from '@/lib/api';
import { homepageErrorMessage, inquiryFileUrl } from './homepageApi';

// 종류 배지 색(시안 15-3: 무료 점검 초록·프로젝트 상담 파랑, 나머지는 글자만)
const KIND_TONE: Partial<Record<InquiryRow['kind'], BadgeTone>> = { check: 'approved', quick: 'info' };

const STATUS_TONE: Record<InquiryStatus, BadgeTone> = {
    new: 'info',
    in_progress: 'pending',
    done: 'approved',
};
const WHEN = new Intl.DateTimeFormat('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
});
type StatusTab = InquiryStatus | '';
type Assignee = { mb_no: number; user_name: string };
// 기간 거르기(시안 15) — 서버가 7·30·90일만 받음
const PERIODS = [['', '기간: 전체'], ['7', '기간: 최근 7일'], ['30', '기간: 최근 30일'], ['90', '기간: 최근 90일']] as const;

// 문의(피그마 '관리자PC_15_문의') — 상태 탭(건수)·종류, 흰 카드 표. 목록은 이름·회사만, 연락처·내용은 상세에서만(개인정보 최소)
export function InquiriesPanel() {
    const router = useRouter();
    const [kind, setKind] = useState('');
    const [assignee, setAssignee] = useState(''); // '' 전체 · none 미배정 · me 나 · 직원 번호
    const [days, setDays] = useState('');
    const people = useApiData<{ users?: Assignee[] }>('/api/admin/homepage/inquiries/assignees', undefined, 'GET');
    const users = people.state.status === 'ok' ? (people.state.data.users ?? []) : [];
    const [status, setStatus] = useState<StatusTab>('');
    const [opened, setOpened] = useOpenParam(); // 통합 검색의 ?open=<id>도 받음
    const [page, setPage] = useState(1);
    const query = new URLSearchParams({
        ...(kind && { kind }),
        ...(status && { status }),
        ...(assignee && { assignee }),
        ...(days && { days }),
        page: String(page),
    }).toString();
    const { state, reload, refresh } = useApiData<{
        rows?: InquiryRow[];
        total?: number;
        byStatus?: Partial<Record<InquiryStatus, number>>;
    }>(`/api/admin/homepage/inquiries?${query}`, undefined, 'GET');
    const rows = state.status === 'ok' ? (state.data.rows ?? []) : [];
    const by = state.status === 'ok' ? state.data.byStatus : undefined;
    const tabs: { value: StatusTab; label: string; count?: number }[] = [
        {
            value: '',
            label: '전체',
            count: by && Object.values(by).reduce((a, b) => a + (b ?? 0), 0),
        },
        ...(Object.entries(INQUIRY_STATUS_LABEL) as [InquiryStatus, string][]).map(([v, l]) => ({
            value: v as StatusTab,
            label: l,
            count: by && (by[v] ?? 0),
        })),
    ];

    return (
        <>
            <PillTabs label="상태" items={tabs} value={status} onChange={v => (setStatus(v), setPage(1))} />
            <div className="flex flex-wrap gap-2">
                <select aria-label="종류" className={FIELD} value={kind} onChange={e => (setKind(e.target.value), setPage(1))}>
                    <option value="">전체 종류</option>
                    {Object.entries(INQUIRY_KIND_LABEL).map(([v, l]) => (
                        <option key={v} value={v}>
                            {l}
                        </option>
                    ))}
                </select>
                <select aria-label="담당자" className={FIELD} value={assignee} onChange={e => (setAssignee(e.target.value), setPage(1))}>
                    <option value="">담당자: 전체</option>
                    <option value="me">담당자: 나</option>
                    <option value="none">담당자: 미배정</option>
                    {users.map(u => (
                        <option key={u.mb_no} value={u.mb_no}>
                            담당자: {u.user_name}
                        </option>
                    ))}
                </select>
                <select aria-label="기간" className={FIELD} value={days} onChange={e => (setDays(e.target.value), setPage(1))}>
                    {PERIODS.map(([v, l]) => (
                        <option key={v} value={v}>
                            {l}
                        </option>
                    ))}
                </select>
            </div>
            <div className={TABLE_CARD}>
                {state.status === 'loading' && <Skeleton className="h-48 w-full" />}
                {state.status === 'error' && <ErrorState onRetry={reload} />}
                {state.status === 'ok' &&
                    (!rows.length ? (
                        <EmptyState message="문의가 없어요" />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[40rem] text-sm">
                                <caption className="sr-only">문의 목록</caption>
                                <thead className={THEAD}>
                                    <tr>
                                        <th scope="col">상태</th>
                                        <th scope="col">종류</th>
                                        <th scope="col">회사 · 이름</th>
                                        <th scope="col">담당자</th>
                                        <th scope="col">받은 시각</th>
                                    </tr>
                                </thead>
                                <tbody className={TBODY}>
                                    {rows.map(r => (
                                        <tr key={r.id} className={opened === r.id ? 'bg-primary-soft' : 'hover:bg-surface'}>
                                            <td className="w-20">
                                                <Badge tone={STATUS_TONE[r.status]}>{INQUIRY_STATUS_LABEL[r.status]}</Badge>
                                            </td>
                                            <td className="w-28 whitespace-nowrap text-muted">{KIND_TONE[r.kind] ? <Badge tone={KIND_TONE[r.kind]!}>{INQUIRY_KIND_LABEL[r.kind]}</Badge> : INQUIRY_KIND_LABEL[r.kind]}</td>
                                            <td>
                                                <button
                                                    type="button"
                                                    onClick={() => setOpened(r.id)}
                                                    className="text-left font-semibold hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                                                >
                                                    {r.company} / {r.name}
                                                </button>
                                                {r.category && <span className="ml-2 text-xs text-faint">{INQUIRY_CATEGORY_LABEL[r.category] ?? r.category}</span>}
                                                {/* 무료 점검 결과의 '시급'(미흡) 항목 수 — 시안 15-3 */}
                                                {!!r.check_urgent && <span className="ml-2 text-xs font-semibold text-rejected-fg">시급 {r.check_urgent}</span>}
                                            </td>
                                            <td className="w-24 whitespace-nowrap text-muted">{r.assignee_name ?? '—'}</td>
                                            <td className="w-36 whitespace-nowrap tabular-nums text-muted">{WHEN.format(new Date(r.created_at))}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ))}
            </div>
            {state.status === 'ok' && <Pager page={page} total={state.data.total ?? 0} onPage={setPage} />}
            {opened !== null && (
                <InquiryDialog
                    users={users}
                    id={opened}
                    onClose={() => setOpened(null)}
                    onSaved={() => {
                        refresh();
                        router.refresh(); // 사이드 메뉴 '문의' 배지(서버 layout에서 셈)
                    }}
                />
            )}
        </>
    );
}

// 문의 상세(피그마 '관리자PC_15-1') — 오른쪽 패널: 상태·담당자, 연락처, 대화(고객 문의·답변 메일·내부 메모), 아래 답변/메모 쓰기
type Message = { id: number; kind: 'reply' | 'memo'; body: string; mailed_to: string | null; created_at: string; author_name: string | null };

function InquiryDialog({ id, users, onClose, onSaved }: { id: number; users: Assignee[]; onClose: () => void; onSaved: () => void }) {
    const { state, reload, refresh } = useApiData<{
        inquiry?: InquiryRow;
        files?: InquiryFile[];
        messages?: Message[];
    }>(`/api/admin/homepage/inquiries/${id}`, undefined, 'GET');
    const inquiry = state.status === 'ok' ? state.data.inquiry : undefined;
    return (
        <Modal open side title={`문의 상세 #${id}`} onClose={onClose}>
            {state.status === 'loading' && <Skeleton className="h-48 w-full" />}
            {state.status === 'error' && <ErrorState onRetry={reload} />}
            {inquiry && (
                <InquiryDetail
                    key={inquiry.id}
                    users={users}
                    inquiry={inquiry}
                    files={state.status === 'ok' ? (state.data.files ?? []) : []}
                    messages={state.status === 'ok' ? (state.data.messages ?? []) : []}
                    onSaved={() => {
                        refresh();
                        onSaved();
                    }}
                />
            )}
        </Modal>
    );
}

function InquiryDetail({ inquiry, users, files, messages, onSaved }: { inquiry: InquiryRow; users: Assignee[]; files: InquiryFile[]; messages: Message[]; onSaved: () => void }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 상태·담당자·답변 막음
    const [status, setStatus] = useState<InquiryStatus>(inquiry.status);
    const [assignee, setAssignee] = useState(inquiry.assignee ? String(inquiry.assignee) : '');

    // 상태·담당자는 고르면 바로 저장(담당자 지정은 그 직원에게 웹 알림)
    const changeStatus = async (value: InquiryStatus) => {
        const before = status;
        setStatus(value);
        try {
            await apiFetch(`/api/admin/homepage/inquiries/${inquiry.id}`, { method: 'POST', body: { status: value } });
            toast('상태를 바꿨어요');
            onSaved();
        } catch (e) {
            setStatus(before);
            toast(homepageErrorMessage(e));
        }
    };
    const assign = async (value: string) => {
        const before = assignee;
        setAssignee(value);
        try {
            await apiFetch(`/api/admin/homepage/inquiries/${inquiry.id}/assign`, { method: 'POST', body: { mbNo: value ? Number(value) : null } });
            toast(value ? '담당자를 지정했어요' : '담당자를 뺐어요');
            onSaved();
        } catch (e) {
            setAssignee(before);
            toast(homepageErrorMessage(e));
        }
    };

    const rows: [string, React.ReactNode][] = [
        ['연락처', inquiry.phone],
        ['이메일', inquiry.email || '-'],
        ...(inquiry.kind === 'estimate'
            ? ([
                  ['제작 분류', INQUIRY_CATEGORY_LABEL[inquiry.category ?? ''] ?? inquiry.category ?? '-'],
                  ['연락 수단', CONTACT_METHOD_LABEL[inquiry.contact_method ?? ''] ?? '-'],
              ] as [string, React.ReactNode][])
            : []),
        ...(inquiry.check
            ? ([
                  ['사이트', inquiry.check.url],
                  ['동의', '개인정보 수집 · 이용(점검 결과 함께 전달)'],
              ] as [string, React.ReactNode][])
            : []),
    ];

    return (
        <div className="flex flex-col gap-4 text-sm">
            <div>
                <div className="flex flex-wrap gap-1.5">
                    <Badge tone={STATUS_TONE[status]}>{INQUIRY_STATUS_LABEL[status]}</Badge>
                    <Badge tone="neutral">{INQUIRY_KIND_LABEL[inquiry.kind]}</Badge>
                </div>
                <p className="mt-2 text-xl font-bold break-words">
                    {inquiry.company} / {inquiry.name}
                </p>
                <p className="mt-1 text-xs text-faint">
                    {new Date(inquiry.created_at).toLocaleString('ko-KR')}
                    {inquiry.check?.via && ` · 무료 점검 결과 → '${inquiry.check.via}'`}
                </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 font-medium">
                    <span className="sr-only">처리 상태</span>
                    <select className={FIELD} value={status} disabled={!canEdit} onChange={e => changeStatus(e.target.value as InquiryStatus)}>
                        {Object.entries(INQUIRY_STATUS_LABEL).map(([v, l]) => (
                            <option key={v} value={v}>
                                상태: {l}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="flex items-center gap-2 font-medium">
                    <span className="sr-only">담당자</span>
                    <select className={FIELD} value={assignee} disabled={!canEdit} onChange={e => assign(e.target.value)}>
                        <option value="">담당자: 미배정</option>
                        {users.map(u => (
                            <option key={u.mb_no} value={u.mb_no}>
                                담당자: {u.user_name}
                            </option>
                        ))}
                    </select>
                </label>
            </div>
            <dl className="grid grid-cols-[5rem_1fr] gap-x-3 gap-y-2.5 rounded-2xl bg-surface p-4">
                {rows.map(([k, v]) => (
                    <div key={k} className="contents">
                        <dt className="text-muted">{k}</dt>
                        <dd className="font-semibold break-words">{v || '-'}</dd>
                    </div>
                ))}
            </dl>

            {inquiry.check && <InquiryCheckPanel check={inquiry.check} />}

            <section aria-label="대화" className="flex flex-col gap-2">
                <p className="text-muted">대화</p>
                <Bubble tone="customer" who={`고객 · ${inquiry.name}`} when={inquiry.created_at}>
                    {/* 고객이 쓴 글 — HTML로 해석하지 않고 글자 그대로 */}
                    <p className="whitespace-pre-wrap break-words">{inquiry.body}</p>
                    {files.length > 0 && (
                        <ul className="mt-2 flex flex-wrap gap-1.5">
                            {files.map(f => (
                                <li key={f.id}>
                                    <a href={inquiryFileUrl(inquiry.id, f.id)} className="inline-flex items-center gap-1 rounded-md border border-line bg-white px-2 py-1 text-xs hover:text-primary">
                                        <Paperclip aria-hidden className="size-3.5" />
                                        {f.name} · {Math.ceil(f.size / 1024)}KB
                                    </a>
                                </li>
                            ))}
                        </ul>
                    )}
                </Bubble>
                {inquiry.admin_memo && (
                    <Bubble tone="memo" who="예전 관리 메모" note="고객에게 안 보임">
                        <p className="whitespace-pre-wrap break-words">{inquiry.admin_memo}</p>
                    </Bubble>
                )}
                {messages.map(m => (
                    <Bubble
                        key={m.id}
                        tone={m.kind === 'reply' ? 'reply' : 'memo'}
                        who={m.kind === 'reply' ? `${m.author_name ?? '관리자'} (답변)` : `내부 메모 · ${m.author_name ?? '관리자'}`}
                        when={m.created_at}
                        note={m.kind === 'reply' ? '메일 보냄' : '고객에게 안 보임'}
                    >
                        <p className="whitespace-pre-wrap break-words">{m.body}</p>
                    </Bubble>
                ))}
            </section>
            {canEdit && <Composer inquiry={inquiry} onSent={s => (setStatus(s), onSaved())} />}
        </div>
    );
}

const BUBBLE_TONE = { customer: 'bg-surface', reply: 'bg-primary-soft', memo: 'bg-pending-bg' } as const;
const BUBBLE_WHEN = new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

function Bubble({ tone, who, when, note, children }: { tone: keyof typeof BUBBLE_TONE; who: string; when?: string; note?: string; children: React.ReactNode }) {
    return (
        <div className={`rounded-xl px-4 py-3 ${BUBBLE_TONE[tone]}`}>
            <p className="mb-1 text-xs">
                <span className="font-semibold text-ink">{who}</span>
                <span className="ml-1.5 text-faint">{[when && BUBBLE_WHEN.format(new Date(when)), note].filter(Boolean).join(' · ')}</span>
            </p>
            {children}
        </div>
    );
}

// 아래 입력 — 고객에게 답변(메일로 보냄) / 내부 메모
function Composer({ inquiry, onSent }: { inquiry: InquiryRow; onSent: (status: InquiryStatus) => void }) {
    const [kind, setKind] = useState<'reply' | 'memo'>(inquiry.email ? 'reply' : 'memo');
    const [body, setBody] = useState('');
    const [markDone, setMarkDone] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const send = async () => {
        setBusy(true);
        setError('');
        try {
            const r = await apiFetch<{ status: InquiryStatus }>(`/api/admin/homepage/inquiries/${inquiry.id}/messages`, { method: 'POST', body: { kind, body, markDone: kind === 'reply' && markDone } });
            toast(kind === 'reply' ? '답변을 메일로 보냈어요' : '메모를 남겼어요');
            setBody('');
            onSent(r.status);
        } catch (e) {
            setError(
                e instanceof ApiError && e.reason === 'Mail failed'
                    ? '메일을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요. (사이트 설정 › 연동에서 메일 연결을 확인할 수 있어요)'
                    : e instanceof ApiError && e.reason === 'No email'
                      ? '고객 이메일이 없어 답변 메일을 보낼 수 없어요. 전화로 연락한 뒤 내부 메모로 남겨 주세요.'
                      : homepageErrorMessage(e),
            );
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="flex flex-col gap-2 rounded-2xl border border-line p-3">
            <div className="flex gap-1.5" role="group" aria-label="쓰기 종류">
                {(
                    [
                        ['reply', '고객에게 답변'],
                        ['memo', '내부 메모'],
                    ] as const
                ).map(([v, l]) => (
                    <button
                        key={v}
                        type="button"
                        aria-pressed={kind === v}
                        disabled={v === 'reply' && !inquiry.email}
                        onClick={() => setKind(v)}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-40 ${kind === v ? 'bg-ink text-white' : 'bg-surface text-ink'}`}
                    >
                        {l}
                    </button>
                ))}
            </div>
            <textarea
                aria-label={kind === 'reply' ? '고객에게 보낼 답변' : '내부 메모'}
                rows={4}
                maxLength={5000}
                value={body}
                onChange={e => setBody(e.target.value)}
                placeholder={kind === 'reply' ? `${inquiry.email}로 보낼 답변을 입력하세요. 원래 문의 내용이 메일 아래에 함께 들어가요.` : '고객에게 보이지 않는 메모예요.'}
                className={`${FIELD} resize-y`}
            />
            {error && (
                <p role="alert" className="text-xs text-rejected-fg">
                    {error}
                </p>
            )}
            <div className="flex items-center gap-3">
                {kind === 'reply' && (
                    <label className="flex items-center gap-1.5 text-xs">
                        <input type="checkbox" checked={markDone} onChange={e => setMarkDone(e.target.checked)} className="size-4 accent-primary" />
                        답변 완료로 바꾸기
                    </label>
                )}
                <Button className="ml-auto" disabled={busy || !body.trim()} onClick={send}>
                    {busy ? '보내는 중…' : kind === 'reply' ? '답변 보내기' : '메모 남기기'}
                </Button>
            </div>
        </div>
    );
}
