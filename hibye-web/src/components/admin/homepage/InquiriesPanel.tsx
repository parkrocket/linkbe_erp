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
import { NoticeLine } from './HomepageTab';
import { useOpenParam } from './useOpenParam';
import { Pager } from './Pager';
import { useCanEdit } from '@/components/ui/CanEdit';
import { toast } from '@/components/ui/Feedback';
import { apiFetch } from '@/lib/api';
import { homepageErrorMessage, inquiryFileUrl, updateInquiry } from './homepageApi';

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
                                            <td className="w-28 whitespace-nowrap text-muted">{INQUIRY_KIND_LABEL[r.kind]}</td>
                                            <td>
                                                <button
                                                    type="button"
                                                    onClick={() => setOpened(r.id)}
                                                    className="text-left font-semibold hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
                                                >
                                                    {r.company} / {r.name}
                                                </button>
                                                {r.category && <span className="ml-2 text-xs text-faint">{INQUIRY_CATEGORY_LABEL[r.category] ?? r.category}</span>}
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

// 문의 상세(피그마 '관리자PC_15-1') — 오른쪽 패널
function InquiryDialog({ id, users, onClose, onSaved }: { id: number; users: Assignee[]; onClose: () => void; onSaved: () => void }) {
    const { state, reload } = useApiData<{
        inquiry?: InquiryRow;
        files?: InquiryFile[];
    }>(`/api/admin/homepage/inquiries/${id}`, undefined, 'GET');
    const inquiry = state.status === 'ok' ? state.data.inquiry : undefined;
    return (
        <Modal open side title={`문의 상세 #${id}`} onClose={onClose}>
            {state.status === 'loading' && <Skeleton className="h-48 w-full" />}
            {state.status === 'error' && <ErrorState onRetry={reload} />}
            {inquiry && <InquiryDetail key={inquiry.id} users={users} inquiry={inquiry} files={state.status === 'ok' ? (state.data.files ?? []) : []} onSaved={onSaved} />}
        </Modal>
    );
}

function InquiryDetail({ inquiry, users, files, onSaved }: { inquiry: InquiryRow; users: Assignee[]; files: InquiryFile[]; onSaved: () => void }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const [status, setStatus] = useState<InquiryStatus>(inquiry.status);
    const [memo, setMemo] = useState(inquiry.admin_memo ?? '');
    const [assignee, setAssignee] = useState(inquiry.assignee ? String(inquiry.assignee) : '');
    // 담당자는 고르면 바로 저장(지정된 직원에게 웹 알림)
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
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState<{
        tone: 'ok' | 'error';
        text: string;
    } | null>(null);

    const save = async () => {
        setSaving(true);
        setNotice(null);
        try {
            await updateInquiry(inquiry.id, { status, adminMemo: memo });
            toast('저장했어요');
            setNotice({ tone: 'ok', text: '저장했어요.' });
            onSaved();
        } catch (e) {
            setNotice({ tone: 'error', text: homepageErrorMessage(e) });
        } finally {
            setSaving(false);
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
    ];

    return (
        <div className="flex flex-col gap-4 text-sm">
            <div>
                <div className="flex flex-wrap gap-1.5">
                    <Badge tone={STATUS_TONE[inquiry.status]}>{INQUIRY_STATUS_LABEL[inquiry.status]}</Badge>
                    <Badge tone="neutral">{INQUIRY_KIND_LABEL[inquiry.kind]}</Badge>
                </div>
                <p className="mt-2 text-xl font-bold break-words">
                    {inquiry.company} / {inquiry.name}
                </p>
                <p className="mt-1 text-xs text-faint">{new Date(inquiry.created_at).toLocaleString('ko-KR')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 font-medium">
                <span className="sr-only">처리 상태</span>
                <select className={FIELD} value={status} onChange={e => setStatus(e.target.value as InquiryStatus)}>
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
            <div>
                <p className="mb-1.5 text-muted">문의 내용</p>
                {/* 고객이 쓴 글 — HTML로 해석하지 않고 글자 그대로 */}
                <p className="whitespace-pre-wrap break-words">{inquiry.body}</p>
            </div>
            {files.length > 0 && (
                <ul className="flex flex-col gap-1">
                    {files.map(f => (
                        <li key={f.id}>
                            <a href={inquiryFileUrl(inquiry.id, f.id)} className="inline-flex items-center gap-1.5 text-primary underline-offset-2 hover:underline">
                                <Paperclip aria-hidden className="size-4" />
                                {f.name} <span className="text-xs text-muted">({Math.ceil(f.size / 1024)}KB)</span>
                            </a>
                        </li>
                    ))}
                </ul>
            )}
            <label className="flex flex-col gap-1.5 font-medium">
                관리 메모 (고객에게 보이지 않음)
                <textarea rows={3} maxLength={2000} value={memo} onChange={e => setMemo(e.target.value)} className={`${FIELD} font-normal`} />
            </label>
            <NoticeLine notice={notice} />
            {canEdit && (
            <Button disabled={saving} onClick={save}>
                {saving ? '저장 중…' : '저장'}
            </Button>
            )}
        </div>
    );
}
