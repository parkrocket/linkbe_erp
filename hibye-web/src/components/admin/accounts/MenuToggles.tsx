'use client';

import { FIXED, MENUS, type Level, type MenuKey } from '@/lib/perms';

type Row = { level: Level | undefined; mark?: 'add' | 'remove' | null };
const GROUPS = ['내 업무', '웹사이트', '직원', '설정'] as const;

// 메뉴별 스위치 + 보기/수정(피그마 31·32) — 계정 편집·권한 묶음이 같이 씀
// 홈·근태·일정은 모두 고정(잠금), 계정·권한은 최고 관리자만이라 여기서 못 켬. disabled면 전부 읽기 전용(최고 관리자 묶음)
export function MenuToggles({ row, onChange, disabled = false }: { row: (key: MenuKey) => Row; onChange: (key: MenuKey, level: Level | undefined) => void; disabled?: boolean }) {
    return (
        <div className="flex flex-col gap-4">
            {GROUPS.map(group => (
                <section key={group}>
                    <h3 className="mb-1 text-xs text-faint">{group}</h3>
                    <ul className="flex flex-col gap-1">
                        {MENUS.filter(m => m.group === group).map(m => {
                            const locked = disabled || FIXED.includes(m.key) || m.key === 'accounts';
                            const { level, mark } = m.key === 'accounts' && !disabled ? { level: undefined, mark: null } : row(m.key);
                            const on = level !== undefined;
                            const tint = mark === 'add' ? 'bg-approved-bg/60' : mark === 'remove' ? 'bg-rejected-bg/60' : '';
                            return (
                                <li key={m.key} className={`flex min-h-10 items-center gap-3 rounded-lg px-2 ${tint}`}>
                                    <button
                                        type="button"
                                        role="switch"
                                        aria-checked={on}
                                        aria-label={`${m.label} ${on ? '끄기' : '켜기'}`}
                                        disabled={locked}
                                        onClick={() => onChange(m.key, on ? undefined : 'view')}
                                        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed ${on ? 'bg-primary' : 'bg-line-strong'} ${locked ? 'opacity-60' : ''}`}
                                    >
                                        <span aria-hidden className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`} />
                                    </button>
                                    <span className={`min-w-0 flex-1 truncate text-sm ${on ? 'font-semibold' : 'text-muted'}`}>
                                        {m.label}
                                        {m.key === 'accounts' && !disabled && <span className="ml-1.5 text-xs font-normal text-faint">최고 관리자만</span>}
                                    </span>
                                    {mark === 'add' && <span className="rounded bg-approved-bg px-1.5 py-0.5 text-[11px] font-semibold text-approved-fg">+ 추가함</span>}
                                    {mark === 'remove' && <span className="rounded bg-rejected-bg px-1.5 py-0.5 text-[11px] font-semibold text-rejected-fg">− 뺌</span>}
                                    {on && (
                                        <span className="flex shrink-0 rounded-lg bg-surface p-0.5 text-xs" role="group" aria-label={`${m.label} 단계`}>
                                            {(['view', 'edit'] as const).map(l => (
                                                <button
                                                    key={l}
                                                    type="button"
                                                    aria-pressed={level === l}
                                                    disabled={locked}
                                                    onClick={() => onChange(m.key, l)}
                                                    className={`rounded-md px-2.5 py-1 disabled:cursor-not-allowed ${level === l ? 'bg-white font-semibold text-ink shadow-sm' : 'text-faint'}`}
                                                >
                                                    {l === 'view' ? '보기' : '수정'}
                                                </button>
                                            ))}
                                        </span>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}
        </div>
    );
}
