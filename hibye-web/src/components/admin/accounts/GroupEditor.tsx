'use client';

import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Modal } from '@/components/leave/Modal';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { FIELD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import type { PermGroup } from '@/lib/accounts';
import { ApiError, apiFetch } from '@/lib/api';
import { FIXED, MENU_LABEL, type Level, type MenuKey, type Perms } from '@/lib/perms';
import { confirmDelete, toast } from '@/components/ui/Feedback';
import { MenuToggles } from './MenuToggles';

const ERRORS: Record<string, string> = {
    'Permission changed': '그 사이 다른 관리자가 이 묶음을 바꿨어요. 새로 불러온 뒤 다시 고쳐 주세요.',
    'In use': '이 묶음을 쓰는 계정이 있어서 지울 수 없어요. 계정에서 먼저 빼 주세요.',
    'Fixed group': '이 묶음은 고칠 수 없어요.',
    invalid: '입력을 확인해 주세요. (이름 1~40자)',
};
const errorText = (e: unknown) => (e instanceof ApiError && e.reason && ERRORS[e.reason]) || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
const withoutFixed = (p: Perms): Perms => Object.fromEntries(Object.entries(p).filter(([k]) => !FIXED.includes(k as MenuKey)));

// 계정·권한 › 권한 묶음(피그마 '관리자PC_32') — 왼쪽 묶음 목록, 오른쪽 메뉴 스위치. 묶음을 고치면 쓰는 계정 모두에 반영
export function GroupEditor() {
    const { state, reload } = useApiData<{ groups: PermGroup[] }>('/api/admin/permissions/groups', undefined, 'GET');
    const [selected, setSelected] = useState<number | null>(null);
    const [creating, setCreating] = useState(false);

    if (state.status === 'loading') return <Skeleton className="h-96 w-full" />;
    if (state.status === 'error') return <ErrorState onRetry={reload} />;
    const groups = state.data.groups;
    const current = groups.find(g => g.id === selected) ?? groups.find(g => g.kind === 'custom') ?? groups[0];

    return (
        <div className="flex flex-col gap-4 lg:gap-5">
            <div className="grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-5">
                <nav aria-label="권한 묶음" className="flex flex-col gap-1 rounded-(--radius-card) bg-white p-3">
                    {groups.map(g => (
                        <button
                            key={g.id}
                            type="button"
                            aria-current={g.id === current?.id}
                            onClick={() => setSelected(g.id)}
                            className={`rounded-xl px-3 py-2.5 text-left ${g.id === current?.id ? 'bg-primary-soft text-primary' : 'hover:bg-surface'}`}
                        >
                            <span className="block text-sm font-bold">{g.name}</span>
                            <span className="block text-xs text-faint">
                                {g.count}명{g.kind === 'base' && ' · 자동 지급'}
                                {g.kind === 'super' && ' · 고정'}
                            </span>
                        </button>
                    ))}
                    <button type="button" onClick={() => setCreating(true)} className="mt-1 rounded-xl border border-dashed border-line-strong px-3 py-2.5 text-sm font-semibold text-primary hover:bg-surface">
                        + 새 묶음 만들기
                    </button>
                </nav>
                {current && <GroupForm key={`${current.id}:${current.updatedAt}`} group={current} onChanged={reload} onDeleted={() => (setSelected(null), reload())} />}
            </div>
            <p className="rounded-(--radius-card) bg-pending-bg px-5 py-3.5 text-[13px] text-pending-fg">
                최고 관리자 묶음은 고칠 수 없고, 최고 관리자는 최소 1명 있어야 해요. 계정 · 권한 메뉴는 최고 관리자만 줄 수 있어요.
            </p>
            {creating && (
                <NewGroupDialog
                    groups={groups}
                    onClose={() => setCreating(false)}
                    onCreated={id => (setCreating(false), setSelected(id), reload())}
                />
            )}
        </div>
    );
}

function GroupForm({ group, onChanged, onDeleted }: { group: PermGroup; onChanged: () => void; onDeleted: () => void }) {
    const [perms, setPerms] = useState<Perms>(group.perms);
    const [name, setName] = useState(group.name);
    const [renaming, setRenaming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const fixed = group.kind === 'super';
    const dirty = name !== group.name || JSON.stringify(perms) !== JSON.stringify(group.perms);

    const run = async (fn: () => Promise<unknown>, done: () => void) => {
        setBusy(true);
        setMsg(null);
        try {
            await fn();
            done();
        } catch (e) {
            setMsg({ ok: false, text: errorText(e) });
        }
        setBusy(false);
    };
    const save = () =>
        run(
            () => apiFetch(`/api/admin/permissions/groups/${group.id}`, { method: 'POST', body: { ...(group.kind === 'custom' && { name: name.trim() }), perms: withoutFixed(perms), updatedAt: group.updatedAt } }),
            () => (toast('묶음을 저장했어요'), onChanged()),
        );
    const remove = async () => (await confirmDelete({ title: `'${group.name}' 묶음을 지울까요?`, note: '쓰는 계정이 있으면 지울 수 없어요.' })) && run(() => apiFetch(`/api/admin/permissions/groups/${group.id}`, { method: 'DELETE' }), onDeleted);
    const setLevel = (key: MenuKey, level: Level | undefined) => {
        const next = { ...perms };
        if (level) next[key] = level;
        else delete next[key];
        setPerms(next);
    };

    return (
        <section className="flex flex-col gap-4 rounded-(--radius-card) bg-white p-5 lg:p-6">
            <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                    {renaming ? (
                        <input aria-label="묶음 이름" autoFocus maxLength={40} value={name} onChange={e => setName(e.target.value)} className={`${FIELD} w-full max-w-xs py-1.5 text-lg font-bold`} />
                    ) : (
                        <h2 className="text-lg font-bold">{name}</h2>
                    )}
                    <p className="mt-0.5 text-xs text-muted">
                        {group.kind === 'base' ? '승인된 모든 직원이 자동으로 받아요' : `이 묶음을 쓰는 계정: ${group.members.join(', ') || '없음'}`}
                    </p>
                </div>
                {!fixed && (
                    <div className="flex gap-2">
                        {group.kind === 'custom' && (
                            <>
                                <Button variant="ghost" className="text-rejected-fg" disabled={busy} onClick={remove}>
                                    삭제
                                </Button>
                                <Button variant="secondary" disabled={busy} onClick={() => setRenaming(true)}>
                                    이름 바꾸기
                                </Button>
                            </>
                        )}
                        <Button disabled={busy || !dirty || !name.trim()} onClick={save}>
                            {busy ? '저장 중…' : '저장'}
                        </Button>
                    </div>
                )}
            </div>
            {msg && (
                <p role={msg.ok ? 'status' : 'alert'} className={`text-sm ${msg.ok ? 'text-approved-fg' : 'text-rejected-fg'}`}>
                    {msg.text}
                </p>
            )}
            <MenuToggles disabled={fixed} row={key => ({ level: fixed || FIXED.includes(key) ? 'edit' : perms[key] })} onChange={setLevel} />
        </section>
    );
}

// 새 권한 묶음 만들기(피그마 '관리자PC_32-1') — 이름 + 시작할 묶음을 골라 메뉴를 복사, 그 메뉴들의 보기/수정만 여기서 고침
function NewGroupDialog({ groups, onClose, onCreated }: { groups: PermGroup[]; onClose: () => void; onCreated: (id: number) => void }) {
    const [name, setName] = useState('');
    const [from, setFrom] = useState<number | null>(null);
    const [perms, setPerms] = useState<Perms>({});
    const [rows, setRows] = useState<MenuKey[]>([]); // 시작 묶음의 메뉴(체크를 꺼도 줄은 남김)
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const starts = groups.filter(g => g.kind !== 'super');
    const pick = (g: PermGroup | null) => {
        const p = g ? withoutFixed(g.perms) : {};
        setFrom(g?.id ?? null);
        setPerms(p);
        setRows(Object.keys(p) as MenuKey[]);
    };
    const toggle = (key: MenuKey, level: Level, on: boolean) => {
        const next = { ...perms };
        // 수정을 켜면 보기도, 보기를 끄면 메뉴를 뺌
        if (level === 'edit') next[key] = on ? 'edit' : 'view';
        else if (on) next[key] = next[key] ?? 'view';
        else delete next[key];
        setPerms(next);
    };

    const create = async () => {
        setBusy(true);
        setError('');
        try {
            const r = await apiFetch<{ id: number }>('/api/admin/permissions/groups', { method: 'POST', body: { name: name.trim(), perms } });
            onCreated(r.id);
        } catch (e) {
            setError(errorText(e));
            setBusy(false);
        }
    };
    const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs font-semibold ${on ? 'border-primary bg-primary text-white' : 'border-line bg-white hover:bg-surface'}`;

    return (
        <Modal open size="lg" title="새 권한 묶음 만들기" onClose={onClose}>
            <p className="-mt-3 mb-4 text-xs text-muted">자주 쓰는 권한 조합을 묶어 두고, 직원에게 묶음째 줄 수 있어요.</p>
            <label className="block text-xs font-semibold">
                묶음 이름
                <input value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder="예: 마케팅" className={`${FIELD} mt-1.5 w-full font-normal`} />
            </label>
            <p className="mt-4 mb-1.5 text-xs font-semibold">시작할 때 쓸 묶음</p>
            <div className="flex flex-wrap gap-1.5">
                <button type="button" aria-pressed={from === null} onClick={() => pick(null)} className={chip(from === null)}>
                    비어 있는 상태
                </button>
                {starts.map(g => (
                    <button key={g.id} type="button" aria-pressed={from === g.id} onClick={() => pick(g)} className={chip(from === g.id)}>
                        {g.name}
                    </button>
                ))}
            </div>
            {rows.length > 0 && (
                <table className="mt-4 w-full overflow-hidden rounded-xl border border-line text-sm">
                    <thead className="bg-surface text-xs text-muted">
                        <tr>
                            <th className="px-3 py-2 text-left font-normal">메뉴</th>
                            <th className="w-20 py-2 font-normal">보기</th>
                            <th className="w-20 py-2 font-normal">수정</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map(k => (
                            <tr key={k} className="border-t border-line">
                                <td className="px-3 py-2">{MENU_LABEL[k]}</td>
                                <td className="text-center">
                                    <input type="checkbox" aria-label={`${MENU_LABEL[k]} 보기`} checked={!!perms[k]} onChange={e => toggle(k, 'view', e.target.checked)} className="size-4 accent-primary" />
                                </td>
                                <td className="text-center">
                                    <input type="checkbox" aria-label={`${MENU_LABEL[k]} 수정`} checked={perms[k] === 'edit'} onChange={e => toggle(k, 'edit', e.target.checked)} className="size-4 accent-primary" />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            <p className="mt-2 text-xs text-muted">그 밖의 메뉴는 만든 뒤 권한 묶음 화면에서 고칠 수 있어요.</p>
            {error && (
                <p role="alert" className="mt-2 text-sm text-rejected-fg">
                    {error}
                </p>
            )}
            <div className="mt-5 grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={onClose}>
                    취소
                </Button>
                <Button disabled={busy || !name.trim()} onClick={create}>
                    {busy ? '만드는 중…' : '묶음 만들기'}
                </Button>
            </div>
        </Modal>
    );
}
