'use client';

import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { LEAVE_TONE } from '@/components/dashboard/LeaveBadge';
import { useApiData } from '@/components/dashboard/useApiData';
import { Modal } from '@/components/leave/Modal';
import { Badge, TONE_CLASS, type BadgeTone } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { calendarWeeks, shiftMonth } from '@/lib/calendar';
import { LEAVE_TYPES } from '@/lib/leave';
import { todayLocal } from '@/lib/profile';
import { EVENT_KINDS, eventKindLabel, gridQuery, kstTime, periodText, placeByDate, scheduleErrorMessage, type CalendarItem, type EventKind } from '@/lib/schedule';
import type { LeaveType } from '@/lib/types';
import { confirmDelete } from '@/components/ui/Feedback';
import { EventDialog } from './EventDialog';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const MAX_IN_CELL = 3; // 칸에 보이는 최대 일정, 나머지는 +N
const KIND_LABEL = { event: '일정', leave: '근태', holiday: '공휴일' } as const;

// 근태 일정 제목 '[홍길동] 반차'에서 종류를 찾아 같은 색으로 (못 찾으면 연차 색)
const LEAVE_BY_LABEL: Record<string, LeaveType> = { 연차: 'day', 반차: 'half', 반반차: 'quarter', 휴가: 'vacation', 재택: 'home' };
const leaveTone = (title: string) => LEAVE_TONE[LEAVE_BY_LABEL[title.split(' ').pop() ?? ''] ?? 'day'];

// 일정 종류(시안 25) 색 — 종류 없는 일정은 기본(파랑)
const EVENT_TONE: Record<EventKind, BadgeTone> = { work: 'approved', meeting: 'info', external: 'pending', off: 'rejected' };
const eventTone = (item: CalendarItem): BadgeTone => (item.eventKind ? EVENT_TONE[item.eventKind] : 'info');

const chipClass = (item: CalendarItem) =>
    item.kind === 'holiday'
        ? 'text-rejected-fg'
        : item.kind === 'leave'
          ? TONE_CLASS[leaveTone(item.title)]
          : TONE_CLASS[eventTone(item)];

type Editing = { mode: 'add'; date: string } | { mode: 'edit'; item: CalendarItem };

// 일정 화면 — 월 달력(이웃 달 칸까지 조회), 일정 추가·상세·수정·삭제 (권한은 서버가 판단해 canEdit로 내려줌)
export function SchedulePage() {
    const today = todayLocal();
    const [ym, setYm] = useState(today.slice(0, 7));
    const [day, setDay] = useState<string | null>(null);
    const [detail, setDetail] = useState<CalendarItem | null>(null);
    const [editing, setEditing] = useState<Editing | null>(null);
    const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
    // 상세 팝업 안 오류 — 팝업이 화면 맨 위에 떠 있어 페이지 안내는 가려지므로 팝업 안에 표시
    const [detailError, setDetailError] = useState('');
    const openDetail = (item: CalendarItem) => {
        setDetailError('');
        setDetail(item);
    };

    // +09:00의 '+'가 공백으로 바뀌지 않게 인코딩
    const query = new URLSearchParams(gridQuery(ym)).toString();
    const { state, reload, refresh } = useApiData<CalendarItem[]>(`/api/calendar/events?${query}`, undefined, 'GET');
    const byDate = state.status === 'ok' && Array.isArray(state.data) ? placeByDate(state.data) : new Map<string, CalendarItem[]>();

    const done = (text: string) => {
        setNotice({ tone: 'ok', text });
        refresh(); // 화면 유지한 채 새로고침
    };

    const remove = async (item: CalendarItem) => {
        if (!(await confirmDelete({ title: `'${item.title}' 일정을 삭제할까요?` }))) return;
        try {
            await apiFetch('/api/calendar/delete', { method: 'POST', body: { id: item.id } });
            setDetail(null);
            done('일정을 삭제했어요.');
        } catch (error) {
            setDetailError(scheduleErrorMessage(error));
        }
    };

    return (
        // 피그마 '관리자PC_03_일정' — 제목·설명 / 달 이동·색 안내 / 흰 카드 안 월 달력(얇은 칸 선, 오늘은 파란 알약)
        <main className="flex w-full flex-1 flex-col gap-4 px-4 py-6 lg:px-10 lg:py-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">일정</h1>
                    <p className="mt-1.5 text-sm text-muted">회사 캘린더 일정·근태·공휴일을 한눈에 봐요. 일정은 만든 사람과 관리자만 고칠 수 있어요.</p>
                </div>
                <Button onClick={() => setEditing({ mode: 'add', date: ym === today.slice(0, 7) ? today : `${ym}-01` })}>
                    <Plus aria-hidden className="size-4" />
                    일정 추가
                </Button>
            </div>

            {notice && (
                <p
                    role={notice.tone === 'error' ? 'alert' : 'status'}
                    className={`rounded-lg px-3 py-2.5 text-sm ${notice.tone === 'error' ? 'bg-rejected-bg text-rejected-fg' : 'bg-approved-bg text-approved-fg'}`}
                >
                    {notice.text}
                </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1">
                    <IconButton label="이전 달" onClick={() => setYm(shiftMonth(ym, -1))}>
                        <ChevronLeft className="size-4" strokeWidth={2.5} />
                    </IconButton>
                    <span className="px-1 text-xl font-bold tabular-nums">
                        {ym.slice(0, 4)}년 {Number(ym.slice(5))}월
                    </span>
                    <IconButton label="다음 달" onClick={() => setYm(shiftMonth(ym, 1))}>
                        <ChevronRight className="size-4" strokeWidth={2.5} />
                    </IconButton>
                    {ym !== today.slice(0, 7) && (
                        <Button variant="secondary" className="ml-2 px-3 py-1.5 text-xs" onClick={() => setYm(today.slice(0, 7))}>
                            오늘
                        </Button>
                    )}
                </div>
                {/* 색 안내 — 칸 안 표시와 같은 색 */}
                <ul className="flex flex-wrap gap-1.5 text-xs font-semibold" aria-label="색 안내">
                    <li className="rounded-md bg-rejected-bg px-2 py-0.5 text-rejected-fg">공휴일</li>
                    {LEAVE_TYPES.map(t => (
                        <li key={t.type} className={`rounded-md px-2 py-0.5 ${TONE_CLASS[LEAVE_TONE[t.type]]}`}>
                            {t.label}
                        </li>
                    ))}
                    {EVENT_KINDS.filter(k => k.value !== 'off').map(k => (
                        <li key={k.value} className={`rounded-md px-2 py-0.5 ${TONE_CLASS[EVENT_TONE[k.value]]}`}>
                            {k.label}
                        </li>
                    ))}
                </ul>
            </div>

            <Card className="p-3! lg:p-4!">
                {state.status === 'loading' && <Skeleton className="h-[30rem] w-full" />}
                {state.status === 'error' && <ErrorState onRetry={reload} />}
                {state.status === 'ok' && (
                    <div className="overflow-hidden">
                        <div className="grid grid-cols-7 text-xs font-medium text-muted">
                            {WEEKDAYS.map((w, i) => (
                                <div key={w} className={`px-2 py-2.5 ${i === 0 ? 'text-rejected-fg' : ''}`}>
                                    {w}
                                </div>
                            ))}
                        </div>
                        {calendarWeeks(ym).map(week => (
                            <div key={week[0]} className="grid grid-cols-7 border-t border-line">
                                {week.map((date, i) => {
                                    const items = byDate.get(date) ?? [];
                                    const inMonth = date.startsWith(ym);
                                    const holiday = items.some(it => it.kind === 'holiday');
                                    return (
                                        <div
                                            key={date}
                                            className={`flex min-h-24 min-w-0 flex-col gap-1 border-l border-line p-1.5 first:border-l-0 sm:min-h-28 lg:min-h-[7.25rem] lg:p-2 ${inMonth ? 'bg-white' : 'bg-surface/50'}`}
                                        >
                                            {/* 날짜를 누르면 그날 목록(추가 가능) */}
                                            <button
                                                type="button"
                                                onClick={() => setDay(date)}
                                                aria-label={`${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 일정 ${items.length}건`}
                                                className={`self-start rounded-full px-1.5 py-0.5 text-[13px] font-semibold tabular-nums hover:bg-surface focus-visible:outline-2 focus-visible:outline-primary ${
                                                    date === today
                                                        ? 'bg-primary text-white hover:bg-primary-hover'
                                                        : i === 0 || holiday
                                                          ? 'text-rejected-fg'
                                                          : inMonth
                                                            ? 'text-ink'
                                                            : 'text-faint'
                                                }`}
                                            >
                                                {Number(date.slice(8))}
                                            </button>
                                            {items.slice(0, MAX_IN_CELL).map(it => (
                                                <button
                                                    key={it.id}
                                                    type="button"
                                                    onClick={() => openDetail(it)}
                                                    title={it.title}
                                                    className={`truncate rounded-md px-1.5 py-0.5 text-left text-xs font-semibold focus-visible:outline-2 focus-visible:outline-primary ${chipClass(it)}`}
                                                >
                                                    {!it.allDay && <span className="mr-0.5 font-normal">{kstTime(it.start)}</span>}
                                                    {it.title}
                                                </button>
                                            ))}
                                            {items.length > MAX_IN_CELL && (
                                                <button
                                                    type="button"
                                                    onClick={() => setDay(date)}
                                                    className="self-start px-1 text-[11px] text-muted hover:text-ink"
                                                >
                                                    +{items.length - MAX_IN_CELL}
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        ))}
                    </div>
                )}
            </Card>

            {day && (
                <Modal open title={`${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`} onClose={() => setDay(null)}>
                    {!(byDate.get(day) ?? []).length ? (
                        <EmptyState message="일정이 없어요" />
                    ) : (
                        <ul className="divide-y divide-line">
                            {(byDate.get(day) ?? []).map(it => (
                                <li key={it.id}>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setDay(null);
                                            openDetail(it);
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-1 py-2.5 text-left text-sm hover:bg-surface focus-visible:outline-2 focus-visible:outline-primary"
                                    >
                                        <span
                                            className={`size-2 shrink-0 rounded-full ${it.kind === 'holiday' ? 'bg-rejected-fg' : it.kind === 'leave' ? 'bg-pending-fg' : 'bg-primary'}`}
                                        />
                                        <span className="w-12 shrink-0 text-xs text-muted">{it.allDay ? '종일' : kstTime(it.start)}</span>
                                        <span className="min-w-0 flex-1 truncate font-medium">{it.title}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    <Button
                        variant="secondary"
                        className="mt-4 w-full"
                        onClick={() => {
                            setEditing({ mode: 'add', date: day });
                            setDay(null);
                        }}
                    >
                        <Plus aria-hidden className="size-4" />이 날 일정 추가
                    </Button>
                </Modal>
            )}

            {detail && (
                <Modal open title={detail.title} onClose={() => setDetail(null)}>
                    <dl className="grid grid-cols-[4.5rem_1fr] gap-x-3 gap-y-2 text-sm">
                        <dt className="text-muted">종류</dt>
                        <dd>
                            <Badge
                                tone={detail.kind === 'holiday' ? 'rejected' : detail.kind === 'leave' ? leaveTone(detail.title) : eventTone(detail)}
                            >
                                {(detail.kind === 'event' && eventKindLabel(detail.eventKind)) || KIND_LABEL[detail.kind]}
                            </Badge>
                        </dd>
                        <dt className="text-muted">기간</dt>
                        <dd>{periodText(detail)}</dd>
                        {detail.attendees && (
                            <>
                                <dt className="text-muted">참석자</dt>
                                <dd className="break-words">{detail.attendees}</dd>
                            </>
                        )}
                        {detail.description && (
                            <>
                                <dt className="text-muted">메모</dt>
                                <dd className="whitespace-pre-wrap break-words">{detail.description}</dd>
                            </>
                        )}
                        {detail.creatorName && (
                            <>
                                <dt className="text-muted">만든 사람</dt>
                                <dd>{detail.creatorName}</dd>
                            </>
                        )}
                    </dl>
                    {detail.kind === 'leave' && (
                        <p className="mt-4 rounded-lg bg-surface px-3 py-2.5 text-sm text-muted">
                            근태 일정은 여기서 바꿀 수 없어요. 취소는{' '}
                            <Link href="/vaca" className="font-semibold text-primary underline-offset-2 hover:underline">
                                근태 화면
                            </Link>
                            에서 해주세요.
                        </p>
                    )}
                    {detail.kind === 'event' && !detail.canEdit && (
                        <p className="mt-4 text-xs text-muted">일정을 만든 사람과 관리자만 수정·삭제할 수 있어요.</p>
                    )}
                    {detailError && (
                        <p role="alert" className="mt-4 text-sm text-rejected-fg">
                            {detailError}
                        </p>
                    )}
                    {detail.canEdit && (
                        <div className="mt-5 flex justify-end gap-2">
                            <Button variant="ghost" className="text-rejected-fg" onClick={() => remove(detail)}>
                                삭제
                            </Button>
                            <Button
                                variant="secondary"
                                onClick={() => {
                                    setEditing({ mode: 'edit', item: detail });
                                    setDetail(null);
                                }}
                            >
                                수정
                            </Button>
                        </div>
                    )}
                </Modal>
            )}

            {editing && (
                <EventDialog
                    editing={editing}
                    onClose={() => setEditing(null)}
                    onSaved={text => {
                        setEditing(null);
                        done(text);
                    }}
                />
            )}
            {/* 근태 신청 바로가기 — 근태는 일정 추가가 아니라 근태 화면에서 */}
            <p className="mt-4 text-center text-xs text-muted">
                연차·반차·반반차·휴가·재택은{' '}
                {/* 문장 속 링크 — 버튼 모양(안쪽 여백)을 쓰면 앞뒤가 벌어져 보임 */}
                <Link href="/vaca" className="font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">
                    근태 화면
                </Link>
                에서 신청해요.
            </p>
        </main>
    );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            aria-label={label}
            onClick={onClick}
            className="rounded-md p-1.5 text-muted hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-primary"
        >
            {children}
        </button>
    );
}
