// 목록 화면 공통 모양(피그마 시안) — 검은 알약 탭, 흰 카드 표
export const TABLE_CARD = 'rounded-(--radius-card) bg-white p-2 lg:p-3';
export const THEAD =
    'text-left text-xs text-muted [&_th]:bg-surface [&_th]:px-3 [&_th]:py-3 [&_th]:font-medium [&_th]:whitespace-nowrap [&_th:first-child]:rounded-l-lg [&_th:last-child]:rounded-r-lg';
export const TBODY = '[&_td]:px-3 [&_td]:py-3.5 [&_tr]:border-b [&_tr]:border-surface [&_tr:last-child]:border-0';
export const FIELD = 'rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft';

// 상태 등 하나만 고르는 알약 탭 — count가 있으면 이름 옆에 건수
export function PillTabs<T extends string>({
    label,
    items,
    value,
    onChange,
}: {
    label: string;
    items: { value: T; label: string; count?: number }[];
    value: T;
    onChange: (v: T) => void;
}) {
    return (
        <div role="group" aria-label={label} className="flex flex-wrap gap-2">
            {items.map(t => (
                <button
                    key={t.value}
                    type="button"
                    aria-pressed={value === t.value}
                    onClick={() => onChange(t.value)}
                    className={`rounded-full border px-3.5 py-2 text-[13px] font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-primary ${
                        value === t.value ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white text-ink hover:bg-surface'
                    }`}
                >
                    {t.label}
                    {t.count !== undefined && ` ${t.count}`}
                </button>
            ))}
        </div>
    );
}

// 숫자 요약 카드
export function SumCard({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'primary' | 'warning' }) {
    const color = tone === 'primary' ? 'text-primary' : tone === 'warning' ? 'text-pending-fg' : '';
    return (
        <div className="min-w-0 rounded-(--radius-card) bg-white p-4 lg:p-5">
            <p className="truncate text-[13px] font-semibold text-muted">{label}</p>
            <p className={`mt-1.5 truncate text-[22px] font-bold tabular-nums lg:text-[26px] ${color}`}>{value}</p>
            {sub && <p className="mt-1 truncate text-xs text-faint">{sub}</p>}
        </div>
    );
}
