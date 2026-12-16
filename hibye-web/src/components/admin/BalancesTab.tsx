'use client';

import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Modal } from '@/components/leave/Modal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, NoResults } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { toast } from '@/components/ui/Feedback';
import { FIELD, PillTabs, TABLE_CARD, TBODY, THEAD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { ApiError } from '@/lib/api';
import { adminErrorMessage } from '@/lib/authMessages';
import { balanceErrors, bulkChanges, diffBalances, type BalanceChange, type BalanceDraft, type BalanceRow } from '@/lib/balance';
import { saveBalances } from './adminApi';
import { useCanEdit } from '@/components/ui/CanEdit';
import { BalanceHistory, describeChange } from './BalanceHistory';

type Kind = 'stip' | 'vaca';
type Filter = 'all' | 'low' | 'many';
const CURRENT: Record<Kind, (row: BalanceRow) => number | null> = {
    stip: r => r.user_stip,
    vaca: r => r.user_vaca,
};
const LOW = 3; // '얼마 안 남음' — 남은 연차 3일 이하
const MANY = 10; // '많이 남음' — 남은 연차 10일 이상

// 연차·휴가(피그마 '관리자PC_13') — 표에서 여러 명 덮어쓰기 → 사유 → 확인 → 한 번에 저장, 일괄 조정 팝업(28)
export function BalancesTab() {
    const canEdit = useCanEdit(); // 보기 권한만이면 저장 막대·일괄 조정 숨김
    const { state, reload } = useApiData<{ users?: BalanceRow[] }>('/api/admin/balances', undefined, 'GET');
    const [draft, setDraft] = useState<BalanceDraft>({});
    const [reason, setReason] = useState('');
    const [confirming, setConfirming] = useState(false);
    const [saving, setSaving] = useState(false);
    const [bulkOpen, setBulkOpen] = useState(false);
    const [filter, setFilter] = useState<Filter>('all');
    const [q, setQ] = useState('');
    const [notice, setNotice] = useState<{
        tone: 'ok' | 'error';
        text: string;
    } | null>(null);
    const [historyOf, setHistoryOf] = useState<BalanceRow | null>(null);

    if (state.status === 'loading') return <Skeleton className="h-48 w-full" />;
    if (state.status === 'error') return <ErrorState onRetry={reload} />;

    const rows = state.data.users ?? [];
    const stipOf = (r: BalanceRow) => Number(r.user_stip ?? 0);
    const lowCount = rows.filter(r => r.user_status !== 'inactive' && stipOf(r) <= LOW).length;
    const shown = rows.filter(
        r =>
            (filter === 'all' || (r.user_status !== 'inactive' && (filter === 'low' ? stipOf(r) <= LOW : stipOf(r) >= MANY))) &&
            (!q.trim() || r.user_name.includes(q.trim())),
    );
    const changes = diffBalances(rows, draft);
    const valueOf = (row: BalanceRow, kind: Kind) => draft[row.mb_no]?.[kind] ?? String(CURRENT[kind](row) ?? 0);
    const errorOf = (row: BalanceRow, kind: Kind) => balanceErrors(row, draft[row.mb_no])[kind];
    const hasError = rows.some(r => errorOf(r, 'stip') || errorOf(r, 'vaca'));
    const canSave = changes.length > 0 && !hasError && reason.trim().length > 0;

    const edit = (mbNo: number, kind: Kind, value: string) => setDraft(d => ({ ...d, [mbNo]: { ...d[mbNo], [kind]: value } }));
    const resetDraft = () => {
        setDraft({});
        setReason('');
    };

    const save = async () => {
        setSaving(true);
        setNotice(null);
        try {
            const result = await saveBalances(reason.trim(), changes);
            setNotice({
                tone: 'ok',
                text: `${result.changed}명의 연차·휴가를 저장했어요.`,
            });
            resetDraft();
            reload();
        } catch (error) {
            setNotice({ tone: 'error', text: adminErrorMessage(error) });
            // 그 사이 잔여가 바뀜 → 입력값은 버리고 최신 값으로 (덮어쓰기 사고 방지)
            if (error instanceof ApiError && error.reason === 'Balance changed') {
                resetDraft();
                reload();
            }
        } finally {
            setSaving(false);
            setConfirming(false);
        }
    };

    return (
        <>
            {notice && (
                <p
                    role={notice.tone === 'error' ? 'alert' : 'status'}
                    className={`mb-3 rounded-lg px-3 py-2.5 text-sm ${
                        notice.tone === 'error' ? 'bg-rejected-bg text-rejected-fg' : 'bg-approved-bg text-approved-fg'
                    }`}
                >
                    {notice.text}
                </p>
            )}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <PillTabs
                    label="거르기"
                    value={filter}
                    onChange={setFilter}
                    items={[
                        { value: 'all', label: '전체' },
                        { value: 'low', label: '얼마 안 남음', count: lowCount },
                        { value: 'many', label: '많이 남음' },
                    ]}
                />
                <div className="flex items-center gap-2">
                    <input aria-label="이름 검색" placeholder="이름 검색" value={q} onChange={e => setQ(e.target.value)} className={`${FIELD} w-40`} />
                    {canEdit && (
                        <Button variant="secondary" disabled={changes.length > 0} title={changes.length ? '표에서 고친 값을 먼저 저장하거나 되돌려 주세요' : undefined} onClick={() => setBulkOpen(true)}>
                            일괄 조정
                        </Button>
                    )}
                </div>
            </div>
            <p className="mb-3 text-xs text-muted">입력한 값으로 남은 일수를 덮어써요. 연차는 0.25일 단위(반반차), 휴가는 하루 단위예요.</p>

            {!rows.length ? (
                <EmptyState message="직원이 없어요" />
            ) : !shown.length ? (
                <NoResults
                    query={q.trim() || '조건'}
                    onReset={() => {
                        setQ('');
                        setFilter('all');
                    }}
                />
            ) : (
                <div className={TABLE_CARD}>
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[40rem] text-sm">
                            <caption className="sr-only">연차·휴가 목록</caption>
                            <thead className={THEAD}>
                                <tr>
                                    <th scope="col">직원</th>
                                    <th scope="col" className="w-44">
                                        올해 사용 · 예정
                                    </th>
                                    <th scope="col" className="w-32">
                                        남은 연차
                                    </th>
                                    <th scope="col" className="w-32">
                                        남은 휴가
                                    </th>
                                    <th scope="col" className="w-20">
                                        <span className="sr-only">기록</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody className={TBODY}>
                                {shown.map(row => (
                                    // 비활성 직원은 회색 배경 + '비활성' 표시(색만으로 구분하지 않게)
                                    <tr key={row.mb_no} className={row.user_status === 'inactive' ? 'bg-neutral-bg' : ''}>
                                        <td>
                                            <span className="font-bold">{row.user_name}</span>
                                            {row.dept_name && <span className="ml-1.5 text-xs text-muted">{row.dept_name}</span>}
                                            {row.user_status === 'inactive' && (
                                                <span className="ml-1.5">
                                                    <Badge tone="rejected">비활성</Badge>
                                                </span>
                                            )}
                                        </td>
                                        <td className="tabular-nums">
                                            {row.used_stip ?? 0}일{!!row.planned_stip && <span className="text-muted"> · 예정 {row.planned_stip}일</span>}
                                        </td>
                                        {(['stip', 'vaca'] as const).map(kind => (
                                            <td key={kind}>
                                                <BalanceInput
                                                    id={`balance-${row.mb_no}-${kind}`}
                                                    label={`${row.user_name} 남은 ${kind === 'stip' ? '연차' : '휴가'}`}
                                                    step={kind === 'stip' ? 0.25 : 1}
                                                    value={valueOf(row, kind)}
                                                    readOnly={!canEdit}
                                                    low={kind === 'stip' && row.user_status !== 'inactive' && Number(valueOf(row, kind)) === 0}
                                                    changed={draft[row.mb_no]?.[kind] !== undefined && Number(valueOf(row, kind)) !== CURRENT[kind](row)}
                                                    error={errorOf(row, kind)}
                                                    onChange={value => edit(row.mb_no, kind, value)}
                                                />
                                            </td>
                                        ))}
                                        <td>
                                            <Button variant="secondary" className="px-3.5 py-1.5 text-[13px]" onClick={() => setHistoryOf(row)}>
                                                기록
                                            </Button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {canEdit && (changes.length > 0 || hasError) && (
                <div className="sticky bottom-0 mt-3 flex flex-wrap items-center gap-2 border-t border-line bg-white py-3">
                    <span className="text-sm font-bold text-primary">{changes.length}명 변경됨</span>
                    <input
                        aria-label="변경 사유"
                        placeholder="사유 (예: 2027년 연차 부여)"
                        maxLength={200}
                        value={reason}
                        onChange={e => setReason(e.target.value)}
                        className="min-w-48 flex-1 rounded-lg border border-line bg-white px-3 py-2 text-sm focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft"
                    />
                    <Button variant="secondary" onClick={resetDraft}>
                        되돌리기
                    </Button>
                    <Button disabled={!canSave} onClick={() => setConfirming(true)}>
                        저장
                    </Button>
                </div>
            )}

            <Modal open={confirming} title="이대로 저장할까요?" onClose={() => !saving && setConfirming(false)}>
                <ul className="space-y-1.5 text-sm">
                    {changes.map(c => (
                        <li key={c.mbNo} className="flex flex-wrap gap-x-2">
                            <span className="font-bold">{c.name}</span>
                            <span>
                                {[describeChange('연차', c.expectedStip, c.stip), describeChange('휴가', c.expectedVaca, c.vaca)]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </span>
                        </li>
                    ))}
                </ul>
                <p className="mt-4 rounded-lg bg-surface px-3 py-2 text-sm">사유: {reason.trim()}</p>
                <div className="mt-5 flex justify-end gap-2">
                    <Button variant="secondary" disabled={saving} onClick={() => setConfirming(false)}>
                        취소
                    </Button>
                    <Button disabled={saving} onClick={save}>
                        {saving ? '저장 중…' : '확정'}
                    </Button>
                </div>
            </Modal>

            {bulkOpen && (
                <BulkDialog
                    rows={rows.filter(r => r.user_status !== 'inactive')}
                    onClose={() => setBulkOpen(false)}
                    onDone={text => {
                        setBulkOpen(false);
                        setNotice({ tone: 'ok', text });
                        reload();
                    }}
                />
            )}
            {historyOf && <BalanceHistory member={historyOf} onClose={() => setHistoryOf(null)} />}
        </>
    );
}

type Target = 'all' | 'dept' | 'pick';
const DELTAS = [-5, -3, -2, -1, -0.5, 0.5, 1, 2, 3, 5];

// 연차·휴가 일괄 조정(피그마 '관리자PC_28') — 대상(전체 재직자/부서/직원) · 항목 · ±일 · 사유 · 미리보기 → 기존 저장 API로 한 번에
function BulkDialog({ rows, onClose, onDone }: { rows: BalanceRow[]; onClose: () => void; onDone: (text: string) => void }) {
    const [target, setTarget] = useState<Target>('all');
    const [dept, setDept] = useState('');
    const [picked, setPicked] = useState<number[]>([]);
    const [kind, setKind] = useState<Kind>('vaca');
    const [delta, setDelta] = useState(1);
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const depts = [...new Set(rows.map(r => r.dept_name).filter((d): d is string => Boolean(d)))];
    const mbNos = rows.filter(r => (target === 'all' ? true : target === 'dept' ? r.dept_name === dept : picked.includes(r.mb_no))).map(r => r.mb_no);
    const { ok, blocked } = bulkChanges(rows, mbNos, kind, delta);
    const label = kind === 'stip' ? '연차' : '휴가';
    const deltas = kind === 'stip' ? DELTAS : DELTAS.filter(Number.isInteger);

    const apply = async () => {
        setSaving(true);
        setError('');
        try {
            const changes: BalanceChange[] = ok.map(x => x.change);
            const r = await saveBalances(reason.trim(), changes);
            toast('적용했어요');
            onDone(`${r.changed}명의 ${label}를 ${delta > 0 ? '+' : ''}${delta}일 조정했어요.`);
        } catch (e) {
            setError(e instanceof ApiError && e.reason === 'Balance changed' ? '그 사이 남은 일수가 바뀐 사람이 있어요. 닫고 다시 시도해 주세요.' : adminErrorMessage(e));
            setSaving(false);
        }
    };

    const chip = (on: boolean) => `rounded-lg border px-3.5 py-2 text-sm font-semibold ${on ? 'border-primary bg-primary-soft text-primary' : 'border-transparent bg-surface text-ink'}`;
    return (
        <Modal open title="연차 · 휴가 일괄 조정" onClose={() => !saving && onClose()}>
            <div className="flex flex-col gap-4">
                <div role="group" aria-label="대상" className="flex flex-col gap-2 text-sm font-semibold">
                    대상
                    <div className="flex flex-wrap gap-2">
                        <button type="button" aria-pressed={target === 'all'} className={chip(target === 'all')} onClick={() => setTarget('all')}>
                            전체 재직자 {rows.length}명
                        </button>
                        <button type="button" aria-pressed={target === 'dept'} className={chip(target === 'dept')} onClick={() => setTarget('dept')} disabled={!depts.length}>
                            부서 선택
                        </button>
                        <button type="button" aria-pressed={target === 'pick'} className={chip(target === 'pick')} onClick={() => setTarget('pick')}>
                            직원 선택
                        </button>
                    </div>
                    {target === 'dept' && (
                        <select aria-label="부서" className={`${FIELD} font-normal`} value={dept} onChange={e => setDept(e.target.value)}>
                            <option value="">부서 고르기</option>
                            {depts.map(d => (
                                <option key={d}>{d}</option>
                            ))}
                        </select>
                    )}
                    {target === 'pick' && (
                        <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto font-normal">
                            {rows.map(r => (
                                <label key={r.mb_no} className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs ${picked.includes(r.mb_no) ? 'border-primary bg-primary-soft text-primary' : 'border-line'}`}>
                                    <input
                                        type="checkbox"
                                        className="sr-only"
                                        checked={picked.includes(r.mb_no)}
                                        onChange={() => setPicked(p => (p.includes(r.mb_no) ? p.filter(x => x !== r.mb_no) : [...p, r.mb_no]))}
                                    />
                                    {r.user_name}
                                </label>
                            ))}
                        </div>
                    )}
                </div>
                <div role="group" aria-label="항목" className="flex flex-col gap-2 text-sm font-semibold">
                    항목
                    <div className="flex gap-2">
                        {(['stip', 'vaca'] as const).map(k => (
                            <button
                                key={k}
                                type="button"
                                aria-pressed={kind === k}
                                className={chip(kind === k)}
                                onClick={() => {
                                    setKind(k);
                                    if (k === 'vaca' && !Number.isInteger(delta)) setDelta(1);
                                }}
                            >
                                {k === 'stip' ? '연차' : '휴가'}
                            </button>
                        ))}
                    </div>
                </div>
                <label className="flex flex-col gap-2 text-sm font-semibold">
                    조정
                    <select className={`${FIELD} font-normal`} value={delta} onChange={e => setDelta(Number(e.target.value))}>
                        {deltas.map(d => (
                            <option key={d} value={d}>
                                {d > 0 ? '+' : ''}
                                {d}일
                            </option>
                        ))}
                    </select>
                </label>
                <label className="flex flex-col gap-2 text-sm font-semibold">
                    사유 (필수, 기록에 남아요)
                    <input className={`${FIELD} font-normal`} maxLength={200} placeholder="예) 연말 특별 휴가 지급" value={reason} onChange={e => setReason(e.target.value)} />
                </label>
                <div className="rounded-xl bg-surface px-4 py-3 text-[13px]">
                    <p className="mb-1.5 text-xs text-muted">미리보기</p>
                    {!ok.length && !blocked.length && <p className="text-muted">대상을 골라 주세요.</p>}
                    <ul className="flex flex-col gap-1">
                        {ok.slice(0, 5).map(x => (
                            <li key={x.change.mbNo} className="flex justify-between">
                                <span>{x.name}</span>
                                <span className="tabular-nums text-primary">
                                    {label} {x.before}일 → {x.after}일
                                </span>
                            </li>
                        ))}
                        {ok.length > 5 && <li className="text-muted">… 외 {ok.length - 5}명</li>}
                    </ul>
                    {blocked.length > 0 && (
                        <p className="mt-2 text-xs text-rejected-fg">
                            0일 밑이 돼서 빼요: {blocked.map(b => `${b.name}(${b.before}일)`).join(', ')}
                        </p>
                    )}
                </div>
                {error && (
                    <p role="alert" className="text-sm text-rejected-fg">
                        {error}
                    </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                    <Button variant="secondary" disabled={saving} onClick={onClose}>
                        취소
                    </Button>
                    <Button disabled={saving || !ok.length || !reason.trim()} onClick={apply}>
                        {saving ? '적용 중…' : `${ok.length}명에게 적용`}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}

type InputProps = {
    id: string;
    label: string;
    step: number;
    value: string;
    changed: boolean;
    low: boolean;
    readOnly: boolean;
    error: string | null;
    onChange: (value: string) => void;
};

function BalanceInput({ id, label, step, value, changed, low, readOnly, error, onChange }: InputProps) {
    return (
        <span className="flex flex-col gap-1">
            <span className="flex items-center gap-1.5">
                <input
                    id={id}
                    type="number"
                    inputMode="decimal"
                    aria-label={label}
                    min={0}
                    max={365}
                    step={step}
                    value={value}
                    readOnly={readOnly}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? `${id}-error` : undefined}
                    onChange={e => onChange(e.target.value)}
                    className={`w-20 rounded-lg border px-2.5 py-1.5 text-sm font-bold tabular-nums focus-visible:outline-2 focus-visible:outline-primary-soft ${
                        error ? 'border-rejected-fg' : changed ? 'border-primary bg-primary-soft' : low ? 'border-line text-rejected-fg' : 'border-line bg-white text-ink'
                    }`}
                />
                <span className="text-xs text-muted">일</span>
            </span>
            {error && (
                <span id={`${id}-error`} className="text-xs text-rejected-fg">
                    {error}
                </span>
            )}
        </span>
    );
}
