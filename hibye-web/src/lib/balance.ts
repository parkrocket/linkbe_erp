// 관리자 연차·휴가 조정 — 입력 검사와 변경 목록 계산 (서버 utils/balanceValidation.js와 같은 규칙)

export type BalanceRow = {
    mb_no: number;
    user_name: string;
    user_id: string;
    user_stip: number | null;
    user_vaca: number | null;
    user_status?: 'approved' | 'inactive';
    dept_id?: number | null;
    dept_name?: string | null;
    // 올해(KST) 연차·반차 — 오늘까지 사용 / 남은 기간 신청분
    used_stip?: number;
    planned_stip?: number;
};

// 입력칸 문자열 — 키가 없으면 수정하지 않은 칸
export type BalanceDraft = Record<number, { stip?: string; vaca?: string }>;

export type BalanceChange = {
    mbNo: number;
    name: string;
    stip: number;
    vaca: number;
    expectedStip: number | null;
    expectedVaca: number | null;
};

export type BalanceLogRow = {
    id: number;
    kind: 'admin' | 'apply' | 'cancel' | 'grant';
    stip_before: number | null;
    stip_after: number | null;
    vaca_before: number | null;
    vaca_after: number | null;
    memo: string;
    actor_name: string | null;
    created_at: string;
};

export const LOG_KIND_LABEL: Record<BalanceLogRow['kind'], string> = { admin: '관리자 조정', apply: '신청', cancel: '취소', grant: '자동 부여' };

// 이력의 변경자 — 자동 부여는 시스템(사람 없음)
export const actorLabel = (log: Pick<BalanceLogRow, 'kind' | 'actor_name'>) =>
    log.kind === 'grant' ? '자동' : (log.actor_name ?? '알 수 없음');

const MAX_BALANCE = 365;

// 오류 문구, 올바르면 null
export function validateBalance(kind: 'stip' | 'vaca', value: string): string | null {
    if (!value.trim()) return '숫자를 입력해 주세요';
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > MAX_BALANCE) return '0~365 사이로 입력해 주세요';
    if (kind === 'stip' && !Number.isInteger(n * 4)) return '0.25일 단위로 입력해 주세요'; // 반반차(0.25) 때문에
    if (kind === 'vaca' && !Number.isInteger(n)) return '정수로 입력해 주세요';
    return null;
}

// 행 오류 — 한 칸이라도 고친 행은 두 칸 모두 검사 (안 고친 칸의 잘못된 현재값도 함께 저장되므로)
export function balanceErrors(row: BalanceRow, edit: BalanceDraft[number] | undefined): Record<'stip' | 'vaca', string | null> {
    if (!edit) return { stip: null, vaca: null };
    return {
        stip: validateBalance('stip', edit.stip ?? String(row.user_stip ?? 0)),
        vaca: validateBalance('vaca', edit.vaca ?? String(row.user_vaca ?? 0)),
    };
}

// 저장할 변경 목록 — 올바르고 실제로 달라진 행만. 안 바꾼 쪽은 현재값(없으면 0)으로 덮어씀
export function diffBalances(rows: BalanceRow[], draft: BalanceDraft): BalanceChange[] {
    return rows.flatMap(row => {
        const edit = draft[row.mb_no];
        if (!edit) return [];
        const stipText = edit.stip ?? String(row.user_stip ?? 0);
        const vacaText = edit.vaca ?? String(row.user_vaca ?? 0);
        if (validateBalance('stip', stipText) || validateBalance('vaca', vacaText)) return [];
        const stip = Number(stipText);
        const vaca = Number(vacaText);
        if (stip === row.user_stip && vaca === row.user_vaca) return [];
        return [{ mbNo: row.mb_no, name: row.user_name, stip, vaca, expectedStip: row.user_stip, expectedVaca: row.user_vaca }];
    });
}

// 일괄 조정(시안 28) — 고른 사람마다 지금 값 ± n. 결과가 0 밑·단위 안 맞음이면 그 사람은 빼고(blocked) 알려 줌
// 저장은 기존 덮어쓰기 API(expected로 그 사이 변경 막음)를 그대로 씀
export type BulkPreview = { name: string; before: number; after: number };
export function bulkChanges(rows: BalanceRow[], mbNos: number[], kind: 'stip' | 'vaca', delta: number) {
    const ok: (BulkPreview & { change: BalanceChange })[] = [];
    const blocked: BulkPreview[] = [];
    for (const r of rows) {
        if (!mbNos.includes(r.mb_no)) continue;
        const stip = Number(r.user_stip ?? 0);
        const vaca = Number(r.user_vaca ?? 0);
        const before = kind === 'stip' ? stip : vaca;
        const after = before + delta;
        if (validateBalance(kind, String(after))) blocked.push({ name: r.user_name, before, after });
        else
            ok.push({
                name: r.user_name,
                before,
                after,
                change: { mbNo: r.mb_no, name: r.user_name, stip: kind === 'stip' ? after : stip, vaca: kind === 'vaca' ? after : vaca, expectedStip: r.user_stip, expectedVaca: r.user_vaca },
            });
    }
    return { ok, blocked };
}
