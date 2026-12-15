// 계정·권한 화면(피그마 29·31·32) 계산 — 묶음 합치기·개별 조정 표시·결과 요약. 서버 permissionController와 같은 규칙
import { FIXED, MENUS, rank, type Level, type MenuKey, type Perms } from './perms';

export type OverrideLevel = Level | 'none';
export type Override = Partial<Record<MenuKey, OverrideLevel>>;
export type PermGroup = { id: number; name: string; kind: 'base' | 'super' | 'custom'; perms: Perms; members: string[]; count: number; updatedAt: string };
export type Account = {
    mbNo: number;
    name: string;
    email: string;
    dept: string | null;
    status: 'pending' | 'approved' | 'inactive';
    isSuper: boolean;
    twoFactor: boolean; // 2단계 인증(최고 관리자는 늘 true)
    groupIds: number[];
    override: Override;
    updatedAt: string | null;
    extraCount: number;
    removedCount: number;
};

// 직원(기본) + 고른 묶음 → 키별 큰 값, 고정 메뉴(홈·근태·일정)는 늘 수정
export function groupPerms(groups: PermGroup[], ids: number[]): Perms {
    const out: Perms = {};
    for (const g of groups.filter(g => g.kind === 'base' || (g.kind === 'custom' && ids.includes(g.id))))
        for (const [k, v] of Object.entries(g.perms) as [MenuKey, Level][]) if (rank(v) > rank(out[k])) out[k] = v;
    for (const k of FIXED) out[k] = 'edit';
    return out;
}

const finalLevel = (base: Perms, override: Override, key: MenuKey): Level | undefined => {
    const o = override[key];
    if (o === undefined) return base[key];
    return o === 'none' ? undefined : o;
};

// 메뉴 한 줄 — 묶음보다 높으면 '+추가함', 낮추거나 빼면 '−뺌'
export function rowState(base: Perms, override: Override, key: MenuKey): { level: Level | undefined; mark: 'add' | 'remove' | null } {
    const level = finalLevel(base, override, key);
    const diff = rank(level) - rank(base[key]);
    return { level, mark: override[key] === undefined || diff === 0 ? null : diff > 0 ? 'add' : 'remove' };
}

// 스위치(끄면 undefined)·보기/수정을 누름 → 개별 조정. 묶음 값과 같아지면 조정에서 지움
export function applyLevel(base: Perms, override: Override, key: MenuKey, level: Level | undefined): Override {
    const next = { ...override };
    if (rank(level) === rank(base[key])) delete next[key];
    else next[key] = level ?? 'none';
    return next;
}

export function chipSummary(base: Perms, override: Override) {
    let extra = 0;
    let removed = 0;
    for (const k of Object.keys(override) as MenuKey[]) {
        const mark = rowState(base, override, k).mark;
        if (mark === 'add') extra++;
        if (mark === 'remove') removed++;
    }
    return { extra, removed };
}

// 결과 줄 — '묶음 기본 n개 + 추가 a개 − b개 = 메뉴 m개'
export function resultSummary(base: Perms, override: Override) {
    const { extra, removed } = chipSummary(base, override);
    const total = MENUS.filter(m => finalLevel(base, override, m.key) !== undefined).length;
    return { base: Object.keys(base).length, add: extra, remove: removed, total };
}
