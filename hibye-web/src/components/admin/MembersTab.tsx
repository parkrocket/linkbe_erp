'use client';

import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, NoResults } from '@/components/ui/EmptyState';
import type { RunAction } from './useAdminUsers';
import { MemberDialog } from './MemberDialog';
import { Ban, Trash2 } from 'lucide-react';
import { useCanEdit } from '@/components/ui/CanEdit';
import { downloadCsv } from '@/lib/csv';
import { blockIp, changeStatus, deleteApplicant, joinedAt, STATUS_LABEL, STATUS_TONE, type AdminUser, type OrgLists } from './adminApi';

// 상태 탭(시안 '관리자PC_11_직원') — 재직 = 승인
const FILTERS: { value: AdminUser['user_status'] | 'all'; label: string }[] = [
    { value: 'all', label: '전체' },
    { value: 'pending', label: '승인 대기' },
    { value: 'approved', label: '재직' },
    { value: 'inactive', label: '비활성' },
    { value: 'rejected', label: '거절' },
];
const FIELD = 'rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft';

// 직원 관리 — 상태 탭(건수)·부서·검색, 표(이름·부서·직급·가입일·권한·상태·조치), 줄을 누르면 상세 팝업
export function MembersTab({ users, myUserId, run, onChanged }: { users: AdminUser[]; myUserId: string; run: RunAction; onChanged: () => void }) {
    const [opened, setOpened] = useState<number | null>(null);
    const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('all');
    const [dept, setDept] = useState('');
    const [q, setQ] = useState('');
    const org = useApiData<Partial<OrgLists>>('/api/admin/org', undefined, 'GET');
    const depts = org.state.status === 'ok' ? (org.state.data.departments ?? []) : [];
    const positions = org.state.status === 'ok' ? (org.state.data.positions ?? []) : [];
    const nameOf = (list: { id: number; name: string }[], id: number | null) => (id ? (list.find(x => x.id === id)?.name ?? '') : '');
    const word = q.trim().toLowerCase();
    const shown = users.filter(
        u => (filter === 'all' || u.user_status === filter) && (!dept || String(u.dept_id ?? '') === dept) && (!word || u.user_name.toLowerCase().includes(word) || u.user_id.toLowerCase().includes(word)),
    );
    const count = (v: (typeof FILTERS)[number]['value']) => (v === 'all' ? users.length : users.filter(u => u.user_status === v).length);

    return (
        <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div role="group" aria-label="상태 필터" className="flex flex-wrap gap-2">
                    {FILTERS.map(f => (
                        <button
                            key={f.value}
                            type="button"
                            aria-pressed={filter === f.value}
                            onClick={() => setFilter(f.value)}
                            className={`rounded-full border px-3.5 py-2 text-[13px] font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-primary ${
                                filter === f.value ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white text-ink hover:bg-surface'
                            }`}
                        >
                            {f.label} {count(f.value)}
                        </button>
                    ))}
                </div>
                <div className="flex flex-wrap gap-2">
                    <select aria-label="부서" className={FIELD} value={dept} onChange={e => setDept(e.target.value)}>
                        <option value="">전체 부서</option>
                        {depts.map(d => (
                            <option key={d.id} value={d.id}>
                                {d.name}
                            </option>
                        ))}
                    </select>
                    <input type="search" aria-label="이름·이메일 검색" placeholder="이름·이메일 검색" maxLength={100} className={`${FIELD} w-full sm:w-56`} value={q} onChange={e => setQ(e.target.value)} />
                    {/* 엑셀 내려받기(시안 11) — 지금 보이는 목록 그대로 */}
                    <Button
                        variant="secondary"
                        onClick={() =>
                            downloadCsv(
                                '직원',
                                ['이름', '이메일', '연락처', '부서', '직급', '가입일', '권한', '상태'],
                                shown.map(u => [u.user_name, u.user_id, u.user_phone ?? '', nameOf(depts, u.dept_id), nameOf(positions, u.position_id), joinedAt(u.user_datetime), u.user_role === 'admin' ? '최고 관리자' : '직원', STATUS_LABEL[u.user_status]]),
                            )
                        }
                    >
                        엑셀 내려받기
                    </Button>
                </div>
            </div>

            {!shown.length ? (
                q.trim() ? <NoResults query={q.trim()} onReset={() => setQ('')} /> : <EmptyState message="해당하는 직원이 없어요" />
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[56rem] text-left text-sm">
                        <caption className="sr-only">직원 목록</caption>
                        <thead className="text-xs text-muted [&_th]:bg-surface [&_th:first-child]:rounded-l-lg [&_th:last-child]:rounded-r-lg">
                            <tr>
                                {['이름', '부서 · 직급', '가입일', '권한', '상태', ''].map((h, i) => (
                                    <th key={i} scope="col" className="px-4 py-3 font-medium whitespace-nowrap">
                                        {h || <span className="sr-only">조치</span>}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="[&_tr]:border-b [&_tr]:border-surface [&_tr:last-child]:border-0">
                            {shown.map(u => (
                                <MemberRow
                                    key={u.mb_no}
                                    user={u}
                                    deptPos={[nameOf(depts, u.dept_id), nameOf(positions, u.position_id)].filter(Boolean).join(' · ')}
                                    isMe={u.user_id === myUserId}
                                    run={run}
                                    onOpen={() => setOpened(u.mb_no)}
                                />
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <p className="mt-3 text-xs text-faint">비활성화하면 그 즉시 로그인이 막히고, 거래처 접속정보도 볼 수 없어요. 모든 조치는 #hibye-관리에 기록돼요.</p>
            {opened !== null && <MemberDialog mbNo={opened} onClose={() => setOpened(null)} onChanged={onChanged} />}
        </>
    );
}

const ICON_BTN = 'rounded-md p-1.5 text-muted hover:bg-surface focus-visible:outline-2 focus-visible:outline-primary';

// 작은 아이콘 버튼 — IP 차단(마지막 접속 IP가 있을 때), 가입 신청 완전 삭제(승인 대기·거절만)
function IconActions({ user: u, run }: { user: AdminUser; run: RunAction }) {
    const block = () => {
        const reason = window.prompt(
            `${u.user_name}님의 마지막 접속 IP ${u.last_login_ip}을(를) 차단할까요?\n이 IP에서는 hibye.kr에 들어올 수 없어요(같은 IP를 쓰는 다른 사람도).\n\n사유(선택, 200자까지):`,
            '',
        );
        if (reason === null) return;
        void run(() => blockIp(u.last_login_ip ?? '', reason.trim().slice(0, 200), u.mb_no), `IP ${u.last_login_ip}을(를) 차단했어요. '차단 IP' 메뉴에서 해제할 수 있어요.`);
    };
    const remove = () => {
        const typed = window.prompt(`${u.user_name}님(${u.user_id})의 가입 신청을 완전히 삭제할까요? 되돌릴 수 없어요.\n\n계속하려면 "삭제"를 입력해 주세요.`, '');
        if (typed === null) return;
        if (typed.trim() !== '삭제') {
            window.alert('"삭제"를 정확히 입력해야 삭제돼요.');
            return;
        }
        void run(() => deleteApplicant(u.mb_no), `${u.user_name}님의 가입 신청을 삭제했어요.`);
    };
    const canDelete = u.user_status === 'pending' || u.user_status === 'rejected';
    if (!u.last_login_ip && !canDelete) return null;
    return (
        <div className="flex gap-0.5">
            {u.last_login_ip && (
                <button type="button" onClick={block} className={`${ICON_BTN} hover:text-rejected-fg`} aria-label={`${u.user_name}님 IP 차단`} title={`IP 차단 (${u.last_login_ip})`}>
                    <Ban size={16} aria-hidden />
                </button>
            )}
            {canDelete && (
                <button type="button" onClick={remove} className={`${ICON_BTN} hover:text-rejected-fg`} aria-label={`${u.user_name}님 가입 신청 삭제`} title="가입 신청 삭제">
                    <Trash2 size={16} aria-hidden />
                </button>
            )}
        </div>
    );
}

function MemberRow({ user: u, deptPos, isMe, run, onOpen }: { user: AdminUser; deptPos: string; isMe: boolean; run: RunAction; onOpen: () => void }) {
    const btn = 'px-3.5 py-2 text-[13px]';
    const canEdit = useCanEdit(); // 보기 권한만이면 '보기'만, 상태 변경·차단·삭제 숨김
    return (
        <tr>
            <td className="px-4 py-3.5">
                {/* 이름을 누르면 상세 팝업(키보드로도 열림) */}
                <button type="button" onClick={onOpen} aria-label={`${u.user_name}님 정보 보기`} className="text-left focus-visible:outline-2 focus-visible:outline-primary">
                    <span className="font-bold hover:text-primary hover:underline">{u.user_name}</span>
                    {isMe && <span className="ml-1 text-xs text-muted">(나)</span>}
                    <span className="ml-2 text-xs text-faint">{u.user_id}</span>
                </button>
                <span className="mt-0.5 block text-[11px] text-faint">{u.last_login_ip ? `접속 IP ${u.last_login_ip}` : 'IP 기록 없음(11-25 이전 가입·로그인)'}</span>
            </td>
            <td className="px-4 py-3.5 whitespace-nowrap">{deptPos || '-'}</td>
            <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">{joinedAt(u.user_datetime)}</td>
            <td className="px-4 py-3.5">{u.user_role === 'admin' ? <Badge tone="info">최고 관리자</Badge> : <Badge tone="neutral">직원</Badge>}</td>
            <td className="px-4 py-3.5">
                <Badge tone={STATUS_TONE[u.user_status]}>{u.user_status === 'approved' ? '재직' : STATUS_LABEL[u.user_status]}</Badge>
            </td>
            <td className="px-4 py-3.5">
                <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button variant="secondary" className={btn} onClick={onOpen}>
                        {canEdit ? '수정' : '보기'}
                    </Button>
                    {!canEdit ? null : isMe ? (
                        <span className="text-xs text-muted">자기 자신은 변경할 수 없어요</span>
                    ) : (
                        <>
                            {u.user_status === 'approved' && (
                                <Button variant="secondary" className={`${btn} border-rejected-fg/40 text-rejected-fg`} onClick={() => run(() => changeStatus(u.mb_no, 'inactive'), `${u.user_name}님을 비활성화했어요.`)}>
                                    비활성화
                                </Button>
                            )}
                            {(u.user_status === 'inactive' || u.user_status === 'rejected') && (
                                <Button variant="secondary" className={btn} onClick={() => run(() => changeStatus(u.mb_no, 'approved'), `${u.user_name}님을 다시 활성화했어요.`)}>
                                    다시 활성화
                                </Button>
                            )}
                            <IconActions user={u} run={run} />
                        </>
                    )}
                </div>
            </td>
        </tr>
    );
}
