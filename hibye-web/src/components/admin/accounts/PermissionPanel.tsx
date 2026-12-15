'use client';

import { useState } from 'react';
import { Modal } from '@/components/leave/Modal';
import { Button } from '@/components/ui/Button';
import { applyLevel, groupPerms, resultSummary, rowState, type Account, type Override, type PermGroup } from '@/lib/accounts';
import { ApiError, apiFetch } from '@/lib/api';
import { MENUS } from '@/lib/perms';
import { toast } from '@/components/ui/Feedback';
import { MenuToggles } from './MenuToggles';

const ERRORS: Record<string, string> = {
    'Permission changed': '그 사이 다른 관리자가 이 계정을 바꿨어요. 닫고 다시 열어 주세요.',
    'Last admin': '최고 관리자는 최소 1명 있어야 해요.',
    Self: '자기 자신의 권한은 바꿀 수 없어요.',
};

// 계정 권한 편집(피그마 '관리자PC_31') — 오른쪽 패널. 묶음(여러 개) + 메뉴별 더하기/빼기, 저장하면 바로 반영·기록
export function PermissionPanel({ account, groups, onClose, onSaved }: { account: Account; groups: PermGroup[]; onClose: () => void; onSaved: () => void }) {
    const [ids, setIds] = useState<number[]>(account.groupIds);
    const [override, setOverride] = useState<Override>(account.override);
    const [isSuper, setIsSuper] = useState(account.isSuper);
    const [twoFactor, setTwoFactor] = useState(account.twoFactor);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const dirty = isSuper !== account.isSuper || twoFactor !== account.twoFactor || JSON.stringify([...ids].sort()) !== JSON.stringify([...account.groupIds].sort()) || JSON.stringify(override) !== JSON.stringify(account.override);
    const base = groupPerms(groups, ids);
    const sum = resultSummary(base, override);
    const custom = groups.filter(g => g.kind === 'custom');

    const save = async () => {
        setBusy(true);
        setError('');
        try {
            await apiFetch(`/api/admin/permissions/users/${account.mbNo}`, { method: 'POST', body: { groupIds: ids, override, isSuper, twoFactor, updatedAt: account.updatedAt } });
            toast('권한을 저장했어요');
            onSaved();
        } catch (e) {
            setError((e instanceof ApiError && e.reason && ERRORS[e.reason]) || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        }
        setBusy(false);
    };
    const chip = (on: boolean) =>
        `rounded-full border px-3.5 py-1.5 text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${on ? 'border-primary bg-primary-soft text-primary' : 'border-line bg-white text-ink hover:bg-surface'}`;

    return (
        <Modal open side size="lg" title={`${account.name} · 권한 편집`} onClose={onClose} canClose={() => !dirty || window.confirm('저장하지 않은 변경이 있어요. 닫을까요?')}>
            <p className="-mt-3 mb-5 text-xs text-muted">
                {account.email}
                {account.dept && ` · ${account.dept}`}
            </p>
            <h3 className="mb-2 text-[13px] font-semibold">ⓘ 기본 권한 묶음 (여러 개 선택)</h3>
            <div className="flex flex-wrap gap-2">
                <button type="button" disabled className={chip(true)}>
                    ✓ 직원 (기본)
                </button>
                {custom.map(g => {
                    const on = ids.includes(g.id);
                    return (
                        <button key={g.id} type="button" aria-pressed={on} disabled={isSuper} onClick={() => setIds(on ? ids.filter(x => x !== g.id) : [...ids, g.id])} className={chip(on)}>
                            {on && '✓ '}
                            {g.name}
                        </button>
                    );
                })}
                <button type="button" aria-pressed={isSuper} onClick={() => setIsSuper(!isSuper)} className={chip(isSuper)}>
                    {isSuper && '✓ '}최고 관리자
                </button>
            </div>

            {/* 2단계 인증 — 로그인 때 본인 Slack DM 번호 확인. 최고 관리자는 늘 켜짐 */}
            <label className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
                <span>
                    <span className="block text-[13px] font-semibold">2단계 인증</span>
                    <span className="mt-0.5 block text-xs text-muted">{isSuper ? '최고 관리자는 반드시 사용해요' : '로그인할 때 Slack DM으로 보낸 6자리 번호를 한 번 더 확인해요'}</span>
                </span>
                <input type="checkbox" role="switch" checked={isSuper || twoFactor} disabled={isSuper} onChange={e => setTwoFactor(e.target.checked)} className="size-4 accent-primary" />
            </label>

            <div className="mt-6 mb-2 flex flex-wrap items-center gap-2">
                <h3 className="text-[13px] font-semibold">ⓘ 메뉴별 조정 (묶음 기본값에서 더하거나 빼기)</h3>
                {!isSuper && (
                    <button type="button" onClick={() => setOverride({})} className="ml-auto text-xs font-semibold text-primary hover:underline">
                        기본값으로 되돌리기
                    </button>
                )}
            </div>
            <p className="mb-3 flex gap-1.5 text-[11px] font-semibold">
                <span className="rounded bg-approved-bg px-1.5 py-0.5 text-approved-fg">+ 추가함</span>
                <span className="rounded bg-rejected-bg px-1.5 py-0.5 text-rejected-fg">− 뺌</span>
                <span className="rounded bg-surface px-1.5 py-0.5 text-muted">묶음 기본</span>
            </p>
            <MenuToggles
                disabled={isSuper}
                row={key => (isSuper ? { level: 'edit' } : rowState(base, override, key))}
                onChange={(key, level) => setOverride(applyLevel(base, override, key, level))}
            />

            <div className="mt-6 rounded-xl bg-surface p-4 text-[13px]">
                <p className="font-bold">
                    {isSuper ? `결과: 최고 관리자 = 메뉴 ${MENUS.length}개 모두 수정` : `결과: 묶음 기본 ${sum.base}개 + 추가 ${sum.add}개 − ${sum.remove}개 = 메뉴 ${sum.total}개`}
                </p>
                <p className="mt-1 text-xs text-muted">근태 · 경비 · 일정은 &quot;내 것&quot;만 볼 수 있어요(직원 기본). 바꾸면 그 즉시 반영되고, 누가 언제 무엇을 바꿨는지 기록이 남아요.</p>
            </div>
            {error && (
                <p role="alert" className="mt-3 text-sm text-rejected-fg">
                    {error}
                </p>
            )}
            <div className="sticky -bottom-6 -mb-6 mt-5 grid grid-cols-2 gap-2 bg-white pt-4 pb-6 sm:-bottom-8 sm:-mb-8 sm:pb-8">
                <Button variant="secondary" disabled={busy} onClick={() => (!dirty || window.confirm('저장하지 않은 변경이 있어요. 닫을까요?')) && onClose()}>
                    취소
                </Button>
                <Button disabled={busy || !dirty} onClick={save}>
                    {busy ? '저장 중…' : '저장'}
                </Button>
            </div>
        </Modal>
    );
}
