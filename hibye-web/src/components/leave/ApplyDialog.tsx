'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useState } from 'react';
import { DayButton, DayPicker, type DayButtonProps } from 'react-day-picker';
import { ko } from 'react-day-picker/locale';
import 'react-day-picker/style.css';
import { LEAVE_TONE } from '@/components/dashboard/LeaveBadge';
import { todayString, useApiData } from '@/components/dashboard/useApiData';
import { TONE_CLASS } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { apiFetch, ApiError } from '@/lib/api';
import {
    applyErrorMessage,
    balanceAfter,
    fromLocalDay,
    groupTeamByDate,
    HOME_LIMIT_PER_MONTH,
    LEAVE_TYPES,
    leaveLabel,
    monthBounds,
    type Holiday,
    type TeamLeaveDay,
} from '@/lib/leave';
import type { LeaveType, User } from '@/lib/types';
import { Modal } from './Modal';

// 팀원 근태는 날짜 아래 사람 수('팀 N')만 — 종류는 툴팁과 아래 명단(배지 색)에서 보여 줌

// 날짜별 팀원 근태 — 날짜 칸(TeamDayButton)이 읽음. 칸 컴포넌트를 렌더마다 새로 만들면
// 버튼이 다시 마운트돼 키보드 포커스가 풀리므로, 컴포넌트는 고정하고 데이터만 context로 전달
const TeamContext = createContext<Map<string, TeamLeaveDay[]>>(new Map());

function TeamDayButton({ day, modifiers, children, ...props }: DayButtonProps) {
    const team = useContext(TeamContext).get(todayString(day.date)) ?? [];
    // 이미 신청한 날은 주황 점(내 근태)만 — 팀원 점과 겹치지 않게
    const show = team.length > 0 && !modifiers.taken && !modifiers.outside;
    return (
        <DayButton day={day} modifiers={modifiers} {...props} title={show ? team.map(t => `${t.name} ${leaveLabel(t.type)}`).join(', ') : undefined}>
            {children}
            {show && (
                <>
                    <span className="sr-only">, 팀원 {team.length}명 근태</span>
                    {/* 시안: 날짜 아래 '팀 N'(주황) — 이름·종류는 툴팁과 아래 명단 */}
                    <span aria-hidden className="hibye-team-count">
                        팀 {team.length}
                    </span>
                </>
            )}
        </DayButton>
    );
}

const COST_LABEL: Record<LeaveType, string> = {
    day: '−1일',
    half: '−0.5일',
    quarter: '−0.25일 · 오후 4시 퇴근',
    vacation: '−1일',
    home: `월 ${HOME_LIMIT_PER_MONTH}회`,
};
const MAX_DATES = 31; // 서버 MAX_DATES_PER_REQUEST와 동일
// 오늘 0시 (로컬) — 달력의 '오늘 이전' 기준
const startOfToday = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};
type Props = {
    open: boolean;
    user: User;
    // 이미 신청한 날 — 달력에서 표시·선택 불가 (서버도 중복을 다시 검사)
    takenDates: Date[];
    onClose: () => void;
    onApplied: () => void;
    // 관리자 대신 신청(시안 12) — 대상 직원. 잔여 검사는 서버가(관리 화면엔 대상 잔여가 없음)
    target?: { mbNo: number; name: string };
};
const REASON_MAX = 100; // 서버 lk_vacation.reason과 같음

// 종류 + 달력에서 여러 날 선택 → 안내 상자에서 차감·남는 일수 확인 후 신청 (12-14 시안: 확인 단계를 한 화면에 합침)
export function ApplyDialog({ open, user, takenDates, onClose, onApplied, target }: Props) {
    const router = useRouter();
    // 남은 일수가 하루치도 안 되는 종류는 고를 수 없게(12-17 — 0일인데 눌러 보고 신청이 막혀 헷갈림). 관리자 대신 신청은 서버가 검사
    const noBalance = (t: LeaveType) => !target && balanceAfter(user, t, 1)?.enough === false;
    const [type, setType] = useState<LeaveType>(() => LEAVE_TYPES.find(t => !noBalance(t.type))?.type ?? 'home');
    const [selected, setSelected] = useState<Date[]>([]);
    const [reason, setReason] = useState('');
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // 공휴일(오늘부터 1년) — 달력에 빨갛게 표시·선택 불가. 못 불러와도 신청은 가능(서버가 다시 검사)
    const start = startOfToday();
    const holidayRange = `from=${todayString(start)}&to=${todayString(new Date(start.getFullYear() + 1, start.getMonth(), start.getDate()))}`;
    const holidays = useApiData<{ holidays?: Holiday[] }>(`/api/holidays?${holidayRange}`, undefined, 'GET');
    const holidayDates = holidays.state.status === 'ok' ? (holidays.state.data.holidays ?? []).map(h => fromLocalDay(h.date)) : [];

    // 팀원 근태 — 달력에 보이는 달만 (달을 넘기면 다시 불러옴). 못 불러와도 신청에는 영향 없음
    const [month, setMonth] = useState(start);
    const bounds = monthBounds(month);
    const teamData = useApiData<{ leaves?: TeamLeaveDay[] }>(`/api/vacation/team?from=${bounds.from}&to=${bounds.to}`, undefined, 'GET');
    const team = groupTeamByDate(teamData.state.status === 'ok' ? (teamData.state.data.leaves ?? []) : []);

    const dates = [...selected].sort((a, b) => a.getTime() - b.getTime());
    // 고른 날 중 팀원이 쉬는 날 — 요약 아래 명단
    const overlaps = dates.map(d => ({ date: d, people: team.get(todayString(d)) ?? [] })).filter(o => o.people.length);
    const preview = target ? null : balanceAfter(user, type, Math.max(dates.length, 1));
    const blocked = dates.length > 0 && preview !== null && !preview.enough;

    function close() {
        setSelected([]);
        setReason('');
        setMonth(startOfToday());
        setError('');
        onClose();
    }

    async function submit() {
        setSubmitting(true);
        setError('');
        try {
            // 사용자는 서버가 토큰으로 결정 — 날짜·종류만 보냄. 하루라도 안 되면 서버가 전체 거절
            const body = { dates: dates.map(d => todayString(d)), type, reason: reason.trim() || undefined };
            if (target) await apiFetch('/api/admin/leaves/apply', { method: 'POST', body: { ...body, mbNo: target.mbNo } });
            else await apiFetch('/api/apply/applyIn', { method: 'POST', body });
            onApplied();
            close();
        } catch (e) {
            if (e instanceof ApiError && e.status === 401) {
                router.replace(`/login?redirect=${target ? '/admin/leaves' : '/vaca'}`);
                return;
            }
            setError(applyErrorMessage(e));
        } finally {
            setSubmitting(false);
        }
    }

    const remove = (d: Date) => setSelected(prev => prev.filter(x => x.getTime() !== d.getTime()));

    // 피그마 '관리자PC_02_근태' 신청 팝업 — 한 화면에서 종류·날짜를 고르고, 아래 안내 상자에서 차감·남는 일수를 확인한 뒤 신청
    return (
        <Modal open={open} title={target ? `${target.name}님 근태 대신 신청` : '근태 신청'} onClose={close}>
            <div className="flex flex-col gap-5">
                <fieldset>
                    <legend className="mb-2 text-sm font-semibold">종류</legend>
                    <div className="flex flex-wrap gap-2">
                        {LEAVE_TYPES.map(({ type: value, label }) => (
                            <label
                                key={value}
                                title={noBalance(value) ? `남은 ${balanceAfter(user, value, 1)?.label}가 없어요` : COST_LABEL[value]}
                                className="cursor-pointer rounded-lg has-disabled:cursor-not-allowed has-disabled:opacity-40 border border-transparent bg-surface px-3.5 py-2 text-sm font-semibold text-ink transition-colors has-checked:border-primary has-checked:bg-primary-soft has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-primary"
                            >
                                <input type="radio" name="type" value={value} checked={type === value} disabled={noBalance(value)} onChange={() => setType(value)} className="sr-only" />
                                {label}
                            </label>
                        ))}
                    </div>
                    {LEAVE_TYPES.some(t => noBalance(t.type)) && (
                        <p className="mt-2 text-xs text-muted">
                            남은 일수가 없는 종류는 고를 수 없어요(남은 연차 {balanceAfter(user, 'day', 1)?.before ?? 0}일 · 남은 휴가 {balanceAfter(user, 'vacation', 1)?.before ?? 0}일).
                        </p>
                    )}
                </fieldset>

                <div>
                    <p className="mb-2 text-sm font-semibold">날짜 (여러 날 선택 가능)</p>
                    <div className="rounded-xl border border-line px-3 pt-2 pb-3">
                        <TeamContext.Provider value={team}>
                            <DayPicker
                                className="hibye-calendar"
                                mode="multiple"
                                locale={ko}
                                max={MAX_DATES}
                                selected={selected}
                                onSelect={days => setSelected(days ?? [])}
                                month={month}
                                onMonthChange={setMonth}
                                components={{ DayButton: TeamDayButton }}
                                // 주말·공휴일·오늘 이전·이미 신청한 날은 선택 불가 (서버도 같은 규칙으로 다시 검사)
                                disabled={[{ dayOfWeek: [0, 6] }, { before: startOfToday() }, ...takenDates, ...holidayDates]}
                                // 지난 달로는 이동하지 않음
                                startMonth={startOfToday()}
                                modifiers={{ taken: takenDates, holiday: holidayDates }}
                                modifiersClassNames={{ taken: 'hibye-taken', holiday: 'hibye-holiday' }}
                            />
                        </TeamContext.Provider>
                        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 px-1 text-[11px] text-muted">
                            <Legend color="bg-primary">선택</Legend>
                            <Legend color="bg-primary-soft">이미 신청</Legend>
                            <Legend color="bg-dusk">팀원 근태</Legend>
                            <Legend color="bg-faint">공휴일·주말</Legend>
                        </p>
                    </div>
                </div>

                {dates.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-primary">선택 {dates.length}일</span>
                        {dates.map(d => (
                            <button
                                key={d.getTime()}
                                type="button"
                                onClick={() => remove(d)}
                                aria-label={`${SHORT_DATE.format(d)} 빼기`}
                                className="rounded-md bg-primary-soft px-2 py-1 text-xs font-medium text-primary hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-primary"
                            >
                                {SHORT_DATE.format(d)} ×
                            </button>
                        ))}
                    </div>
                )}

                {overlaps.length > 0 && <TeamOverlap overlaps={overlaps} />}
                <label className="text-sm font-semibold">
                    사유 (선택)
                    <input
                        value={reason}
                        maxLength={REASON_MAX}
                        onChange={e => setReason(e.target.value)}
                        placeholder="예) 개인 일정"
                        className="mt-2 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm font-normal focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft"
                    />
                </label>
                {target ? (
                    <p className="rounded-[10px] bg-surface px-4 py-3 text-[13px] leading-relaxed text-muted">
                        {dates.length ? `${dates.length}일 선택 · ` : ''}남은 일수·재택 횟수는 신청할 때 서버가 확인해요. 장부에는 관리자가 대신 신청한 것으로 남아요.
                    </p>
                ) : (
                    <Summary count={dates.length} preview={preview} blocked={blocked} type={type} />
                )}

                {error && (
                    <p role="alert" className="text-sm text-rejected-fg">
                        {error}
                    </p>
                )}

                <div className="grid grid-cols-2 gap-2">
                    <Button variant="secondary" onClick={close}>
                        취소
                    </Button>
                    <Button onClick={submit} disabled={dates.length === 0 || blocked || submitting}>
                        {submitting ? '신청 중…' : dates.length ? `${dates.length}일 신청하기` : '신청하기'}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

const Legend = ({ color, children }: { color: string; children: string }) => (
    <span className="inline-flex items-center gap-1">
        <span aria-hidden className={`inline-block size-2 rounded-full ${color}`} />
        {children}
    </span>
);

const SHORT_DATE = new Intl.DateTimeFormat('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
});

// 고른 날 중 팀원이 쉬는 날 — 날짜별 '이름 종류' 칩 (일정 겹침을 신청 전에 확인)
function TeamOverlap({ overlaps }: { overlaps: { date: Date; people: TeamLeaveDay[] }[] }) {
    return (
        <section aria-label="고른 날 함께 쉬는 팀원" className="rounded-lg border border-line px-3 py-2.5">
            <p className="text-xs font-semibold text-muted">고른 날 함께 쉬는 팀원</p>
            <ul className="mt-1.5 flex max-h-36 flex-col gap-1.5 overflow-y-auto">
                {overlaps.map(({ date, people }) => (
                    <li key={date.getTime()} className="flex items-start gap-2 text-sm">
                        <span className="w-20 shrink-0 pt-0.5 text-xs tabular-nums text-muted">{SHORT_DATE.format(date)}</span>
                        <span className="flex flex-wrap gap-1">
                            {people.map((p, i) => (
                                <span key={i} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE_CLASS[LEAVE_TONE[p.type]]}`}>
                                    {p.name} <span className="font-normal">{leaveLabel(p.type)}</span>
                                </span>
                            ))}
                        </span>
                    </li>
                ))}
            </ul>
        </section>
    );
}

type SummaryProps = {
    count: number;
    preview: ReturnType<typeof balanceAfter>;
    blocked: boolean;
    type: LeaveType;
};

// 선택 요약 — 몇 일, 신청 후 남는 일수, 부족하면 이유
function Summary({ count, preview, blocked, type }: SummaryProps) {
    const tone = blocked ? 'bg-rejected-bg text-rejected-fg' : count ? 'bg-primary-soft text-ink' : 'bg-surface text-muted';
    let text: string;
    if (count === 0) text = '달력에서 날짜를 눌러 선택해 주세요.';
    else if (!preview) text = `재택 ${count}일 · 남은 일수는 그대로예요. 재택은 한 달에 최대 ${HOME_LIMIT_PER_MONTH}회까지 신청할 수 있어요.`;
    else if (blocked) text = `${count}일 선택 · 남은 ${preview.label}가 ${preview.before}일이라 신청할 수 없어요.`;
    else text = `남은 ${preview.label} ${preview.before}일 → ${preview.after}일 · ${preview.days}일 차감돼요.`;
    return (
        <p aria-live="polite" className={`rounded-[10px] px-4 py-3 text-[13px] leading-relaxed ${tone}`}>
            {text}
            {count > 0 && !blocked && ` 신청하면 회사 캘린더에 ${count}건이 등록돼요.`}
            {type === 'half' && count > 0 && <span className="block text-xs">반차는 하루 0.5일씩 차감돼요.</span>}
            {type === 'quarter' && count > 0 && <span className="block text-xs">반반차는 사용시 오후 4시 퇴근(오후사용)으로 제한합니다. (2시간, 0.25일 차감)</span>}
        </p>
    );
}
