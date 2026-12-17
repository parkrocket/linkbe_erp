'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonClass } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { FIELD, PillTabs, TABLE_CARD, TBODY, THEAD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { dDay } from '@/lib/recruit';
import { mmdd, mmddTime, REPORT_GROUPS, REPORT_STATUS_LABEL, REPORT_STATUS_TONE, type ReportGroup, type ReportRow, type ReportStatus } from '@/lib/report';

type Tab = ReportGroup | '';
type ListRes = { rows: ReportRow[]; total: number; byStatus: Partial<Record<ReportStatus, number>> };
const SIZE = 30; // 서버 한 페이지 건수와 같음
const DONE: ReportStatus[] = ['sent', 'consulted', 'done'];
// 시안: 검색·필터도 상태 탭과 같은 알약 모양
const PILL = `${FIELD} rounded-full! px-4! py-2! text-[13px]!`;

// 발송 마감 칸 — 보냈으면 'MM.DD 발송', 아니면 'MM.DD (D-n)'(하루 이하·지남은 빨강)
function deadlineCell(r: ReportRow, today: string) {
    if (DONE.includes(r.status)) return { text: r.sent_at ? `${mmdd(r.sent_at)} 발송` : r.status === 'done' ? '완료' : '발송', urgent: false };
    const d = dDay(r.deadline, today);
    return { text: `${mmdd(r.deadline)} (${d >= 0 ? `D-${d}` : `D+${-d}`})`, urgent: d <= 1 };
}
const consultCell = (r: ReportRow) => (r.consulted_at ? `${mmdd(r.consulted_at)} 완료` : '미정');
const who = (r: ReportRow) => [r.company, r.name].filter(Boolean).join(' · ');

// 개선안 리포트 목록(피그마 '관리자PC_15-4') — 상태 탭·검색·담당자/마감/기간, 표, 엑셀 다운로드
export function ReportList({ today }: { today: string }) {
    const [tab, setTab] = useState<Tab>('');
    const [qInput, setQInput] = useState('');
    const [q, setQ] = useState('');
    const [assignee, setAssignee] = useState('');
    const [deadline, setDeadline] = useState('');
    const [days, setDays] = useState('30');
    const [page, setPage] = useState(1);
    const [users, setUsers] = useState<{ mb_no: number; user_name: string }[]>([]);
    const [downloading, setDownloading] = useState(false);

    // 검색어는 입력이 멈춘 뒤 0.3초에 반영
    useEffect(() => {
        const t = setTimeout(() => (setQ(qInput.trim()), setPage(1)), 300);
        return () => clearTimeout(t);
    }, [qInput]);
    useEffect(() => {
        apiFetch<{ users: { mb_no: number; user_name: string }[] }>('/api/admin/reports/assignees')
            .then(r => setUsers(r.users))
            .catch(() => setUsers([]));
    }, []);

    const filters = new URLSearchParams(Object.entries({ group: tab, q, assignee, deadline, days }).filter(([, v]) => v));
    const { state, reload } = useApiData<ListRes>(`/api/admin/reports?${filters}&page=${page}`, undefined, 'GET');
    const data = state.status === 'ok' ? state.data : null;
    const counts = data?.byStatus ?? {};
    const all = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);
    // 탭(사용자 결정 12-17): 전체 — 현황·엑셀 · 처리 중 — 보내기 전, 발송 마감 가까운 순(담당자 업무 탭) · 발송 완료 — 상담 전 후속 연락 대상 · 상담 연결 — 성과
    const tabs = [
        { value: '' as Tab, label: '전체', count: data ? all : undefined },
        ...REPORT_GROUPS.map(g => ({ value: g.key as Tab, label: g.label, count: data ? g.statuses.reduce((n, s) => n + (counts[s] ?? 0), 0) : undefined })),
    ];
    const pages = data ? Math.max(1, Math.ceil(data.total / SIZE)) : 1;
    const change = <T,>(set: (v: T) => void) => (v: T) => (set(v), setPage(1));

    // 엑셀(CSV) — 지금 필터 그대로 전부
    const download = async () => {
        setDownloading(true);
        try {
            const res = await apiFetch<ListRes>(`/api/admin/reports?${filters}&all=1`);
            downloadCsv(
                `개선안리포트_${today}`,
                ['신청번호', '신청일', '사이트', '회사', '신청자', '마케팅 동의', '상태', '담당자', '검수자', '발송 마감', '발송일', '상담 연결'],
                res.rows.map(r => [r.code, mmdd(r.created_at), r.host, r.company, r.name, r.marketing ? '동의' : '미동의', REPORT_STATUS_LABEL[r.status], r.assignee_name, r.reviewer_name, r.deadline, r.sent_at ? mmddTime(r.sent_at) : '', r.consulted_at ? mmddTime(r.consulted_at) : '']),
            );
        } catch {
            // 실패하면 아무것도 내려받지 않음 — 버튼을 다시 누르면 됨
        }
        setDownloading(false);
    };

    return (
        <div className="flex flex-col gap-4 lg:gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">개선안 리포트</h1>
                    <p className="mt-1.5 hidden text-sm text-muted lg:block">무료 개선안 리포트 신청을 모아 보고 작성 · 발송을 관리해요. 신청하면 바로 접수되고, 신청자 정보는 고객 DB에 함께 쌓여요.</p>
                </div>
                <Button variant="secondary" className="max-lg:hidden" onClick={download} disabled={downloading}>
                    {downloading ? '준비 중…' : '엑셀 다운로드'}
                </Button>
            </div>

            <PillTabs label="상태" items={tabs} value={tab} onChange={change(setTab)} />

            <div className="hidden flex-wrap gap-2 lg:flex">
                <input type="search" aria-label="검색" placeholder="사이트 · 회사명 · 신청번호 검색" className={`${PILL} w-full sm:w-56`} value={qInput} onChange={e => setQInput(e.target.value)} />
                <select aria-label="담당자" className={PILL} value={assignee} onChange={e => change(setAssignee)(e.target.value)}>
                    <option value="">담당자: 전체</option>
                    <option value="me">담당자: 나</option>
                    <option value="none">담당자: 미배정</option>
                    {users.map(u => (
                        <option key={u.mb_no} value={u.mb_no}>
                            담당자: {u.user_name}
                        </option>
                    ))}
                </select>
                <select aria-label="마감" className={PILL} value={deadline} onChange={e => change(setDeadline)(e.target.value)}>
                    <option value="">마감: 전체</option>
                    <option value="soon">마감: 3일 안</option>
                    <option value="overdue">마감: 지남</option>
                </select>
                <select aria-label="기간" className={PILL} value={days} onChange={e => change(setDays)(e.target.value)}>
                    <option value="7">기간: 최근 7일</option>
                    <option value="30">기간: 최근 30일</option>
                    <option value="90">기간: 최근 90일</option>
                    <option value="">기간: 전체</option>
                </select>
            </div>

            {/* 모바일(시안 관리자모바일 — 개선안 리포트): 카드 목록. 표는 PC에서만 */}
            {data && data.rows.length > 0 && (
                <ul className="flex flex-col gap-3 lg:hidden">
                    {data.rows.map(r => {
                        const dl = deadlineCell(r, today);
                        return (
                            <li key={r.id}>
                                <Link href={`/admin/reports/${r.id}`} className="block rounded-(--radius-card) border border-transparent bg-white p-4 hover:border-primary focus-visible:border-primary focus-visible:outline-none">
                                    <span className="flex items-center justify-between gap-2">
                                        <b className="truncate text-base">{r.host}</b>
                                        <Badge tone={REPORT_STATUS_TONE[r.status]}>{REPORT_STATUS_LABEL[r.status]}</Badge>
                                    </span>
                                    <span className="mt-1 block truncate text-[13px] text-muted">
                                        {who(r)} · {r.code}
                                    </span>
                                    <span className="mt-2 flex items-center justify-between text-[13px]">
                                        <span>담당 {r.assignee_name ?? '미배정'}</span>
                                        <b className={`tabular-nums ${dl.urgent ? 'text-error' : ''}`}>{DONE.includes(r.status) ? dl.text : dl.text.replace(/^.*\((.*)\)$/, '$1')}</b>
                                    </span>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            )}

            <div className={`${TABLE_CARD} ${data?.rows.length ? 'hidden lg:block' : ''}`}>
                {state.status === 'loading' && <Skeleton className="h-48 w-full" />}
                {state.status === 'error' && <ErrorState onRetry={reload} />}
                {data &&
                    (!data.rows.length ? (
                        <EmptyState message={q ? `'${q}' 검색 결과가 없어요` : '신청이 없어요'} />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[72rem] text-sm">
                                <caption className="sr-only">개선안 리포트 신청 목록</caption>
                                <thead className={THEAD}>
                                    <tr>
                                        <th scope="col">신청번호</th>
                                        <th scope="col">신청일</th>
                                        <th scope="col">사이트</th>
                                        <th scope="col">회사 · 신청자</th>
                                        <th scope="col">마케팅 동의</th>
                                        <th scope="col">상태</th>
                                        <th scope="col">담당자</th>
                                        <th scope="col">발송 마감</th>
                                        <th scope="col">상담 연결</th>
                                        <th scope="col">
                                            <span className="sr-only">조치</span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className={TBODY}>
                                    {data.rows.map(r => {
                                        const dl = deadlineCell(r, today);
                                        const done = DONE.includes(r.status);
                                        return (
                                            <tr key={r.id} className="hover:bg-primary-soft/40">
                                                <td className="font-semibold whitespace-nowrap tabular-nums">{r.code}</td>
                                                <td className="whitespace-nowrap tabular-nums">{mmdd(r.created_at)}</td>
                                                <td className="max-w-48 truncate font-semibold">{r.host}</td>
                                                <td className="max-w-56 truncate">{who(r)}</td>
                                                <td className="whitespace-nowrap">{r.marketing ? '동의' : '미동의'}</td>
                                                <td>
                                                    <Badge tone={REPORT_STATUS_TONE[r.status]}>{REPORT_STATUS_LABEL[r.status]}</Badge>
                                                </td>
                                                <td className="whitespace-nowrap">{r.assignee_name ?? '미배정'}</td>
                                                <td className={`whitespace-nowrap tabular-nums ${dl.urgent ? 'text-error' : ''}`}>{dl.text}</td>
                                                <td className="whitespace-nowrap tabular-nums">{consultCell(r)}</td>
                                                <td className="text-right">
                                                    <Link href={`/admin/reports/${r.id}`} className={buttonClass('secondary', 'rounded-lg! px-3! py-1.5! text-xs!')}>
                                                        {done ? '보기' : '작성하기'}
                                                    </Link>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ))}
            </div>

            {pages > 1 && (
                <div className="flex items-center justify-center gap-2 text-sm">
                    <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                        이전
                    </Button>
                    <span className="tabular-nums">
                        {page} / {pages}
                    </span>
                    <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>
                        다음
                    </Button>
                </div>
            )}

            <p className="hidden self-start rounded-xl bg-pending-bg px-4 py-3 text-[13px] text-pending-fg lg:block">발송 마감은 신청일로부터 영업일로 세요(기본 5일, 사이트 설정 › 무료 점검 · 리포트에서 바꿔요). 마감 하루 전에는 담당자에게 Slack 알림이 가요.</p>
        </div>
    );
}
