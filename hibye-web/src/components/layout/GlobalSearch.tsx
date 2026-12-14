'use client';

import { Search, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Badge } from '@/components/ui/Badge';
import { apiFetch } from '@/lib/api';
import { BADGE_TONE, canSearch, flatItems, type SearchGroup } from '@/lib/search';

type State = { status: 'idle' } | { status: 'loading' } | { status: 'error' } | { status: 'ok'; q: string; groups: SearchGroup[] };

// 상단 통합 검색(피그마 '관리자PC_57') — 2글자 이상 넣으면 0.3초 뒤 GET /api/search, 묶음별 펼침 목록
// 데스크톱은 상단 바 왼쪽 칸, 모바일은 돋보기를 누르면 상단 바 아래에 칸이 열림
export function GlobalSearch() {
    const router = useRouter();
    const pathname = usePathname();
    const listId = useId();
    const [q, setQ] = useState('');
    const [state, setState] = useState<State>({ status: 'idle' });
    const [active, setActive] = useState(-1);
    // 펼침 목록을 연 화면 주소 — 다른 화면으로 가면 자동으로 닫힌 것으로 봄(effect 없이)
    const [openedAt, setOpenedAt] = useState<string | null>(null);
    const [mobile, setMobile] = useState(false);
    const timer = useRef<number | undefined>(undefined);
    const seq = useRef(0); // 요청 번호 — 늦게 온 이전 응답은 버림

    const open = openedAt === pathname && state.status !== 'idle';
    const items = state.status === 'ok' ? flatItems(state.groups) : [];
    const close = () => setOpenedAt(null);

    const change = (value: string) => {
        setQ(value);
        setActive(-1);
        window.clearTimeout(timer.current);
        const mine = ++seq.current;
        if (!canSearch(value)) return setState({ status: 'idle' });
        setState({ status: 'loading' });
        setOpenedAt(pathname);
        timer.current = window.setTimeout(async () => {
            try {
                const r = await apiFetch<{ groups: SearchGroup[] }>(`/api/search?q=${encodeURIComponent(value.trim())}`);
                if (mine === seq.current) setState({ status: 'ok', q: value.trim(), groups: r.groups });
            } catch {
                if (mine === seq.current) setState({ status: 'error' });
            }
        }, 300);
    };

    const go = (href: string) => {
        close();
        setMobile(false);
        router.push(href);
    };

    const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Escape') return open ? close() : setMobile(false);
        if (!items.length) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpenedAt(pathname);
            setActive(i => (e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            go(items[Math.max(active, 0)].href);
        }
    };

    const optionId = (i: number) => `${listId}-${i}`;
    const total = state.status === 'ok' ? state.groups.reduce((n, g) => n + g.total, 0) : 0;
    let index = -1; // 펼침 목록 안 항목 번호(키보드 선택과 맞춤)

    return (
        <>
            <button
                type="button"
                aria-label="검색 열기"
                aria-expanded={mobile}
                onClick={() => setMobile(v => !v)}
                className="order-last rounded-lg p-2 text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-primary lg:hidden"
            >
                {mobile ? <X className="size-5" aria-hidden /> : <Search className="size-5" aria-hidden />}
            </button>
            <div
                className={`${mobile ? 'max-lg:flex' : 'max-lg:hidden'} max-lg:absolute max-lg:inset-x-0 max-lg:top-16 max-lg:border-b max-lg:border-line max-lg:bg-white max-lg:p-3 lg:relative lg:block lg:w-full lg:max-w-sm`}
                onBlur={e => !e.currentTarget.contains(e.relatedTarget) && close()}
            >
                <div className="relative w-full">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" aria-hidden />
                    <input
                        type="search"
                        role="combobox"
                        aria-label="통합 검색"
                        aria-expanded={open}
                        aria-controls={listId}
                        aria-autocomplete="list"
                        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
                        autoFocus={mobile}
                        maxLength={50}
                        placeholder="문의 · 거래처 · 결제 · 직원 검색"
                        value={q}
                        onChange={e => change(e.target.value)}
                        onFocus={() => state.status !== 'idle' && setOpenedAt(pathname)}
                        onKeyDown={onKeyDown}
                        className="w-full rounded-xl border border-line bg-white py-2.5 pr-3.5 pl-10 text-sm placeholder:text-faint focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft"
                    />
                    {open && (
                        <div className="absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-line bg-white shadow-xl lg:w-[29rem]">
                            <div id={listId} role="listbox" aria-label="검색 결과" className="max-h-[60vh] overflow-y-auto">
                                {state.status === 'loading' && <p className="px-4 py-6 text-center text-sm text-muted">찾는 중…</p>}
                                {state.status === 'error' && <p className="px-4 py-6 text-center text-sm text-rejected-fg">검색하지 못했어요. 잠시 뒤 다시 해 주세요.</p>}
                                {state.status === 'ok' && !items.length && <p className="px-4 py-6 text-center text-sm text-muted">&apos;{state.q}&apos; 검색 결과가 없어요</p>}
                                {state.status === 'ok' &&
                                    state.groups
                                        .filter(g => g.items.length)
                                        .map(g => (
                                            <div key={g.key} role="group" aria-label={g.label} className="border-b border-line last:border-0">
                                                <p className="flex justify-between px-4 pt-3 pb-1 text-xs text-muted">
                                                    <span>{g.label}</span>
                                                    <span className="tabular-nums">{g.total}건</span>
                                                </p>
                                                {g.items.map(item => {
                                                    index += 1;
                                                    const i = index;
                                                    return (
                                                        <div
                                                            key={`${g.key}-${item.id}`}
                                                            id={optionId(i)}
                                                            role="option"
                                                            aria-selected={active === i}
                                                            tabIndex={-1}
                                                            onMouseEnter={() => setActive(i)}
                                                            onMouseDown={e => e.preventDefault()} // 누르는 순간 칸 포커스가 빠져 목록이 닫히지 않게
                                                            onClick={() => go(item.href)}
                                                            className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 ${active === i ? 'bg-surface' : ''}`}
                                                        >
                                                            <span className="min-w-0 flex-1">
                                                                <span className="block truncate text-sm font-semibold">{item.title}</span>
                                                                <span className="block truncate text-xs text-muted">{item.sub}</span>
                                                            </span>
                                                            {item.badge && <Badge tone={BADGE_TONE[item.badge] ?? 'neutral'}>{item.badge}</Badge>}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        ))}
                            </div>
                            {state.status === 'ok' && items.length > 0 && (
                                <p className="flex justify-between bg-surface px-4 py-2 text-[11px] text-muted">
                                    <span>↵ 열기 · ↑↓ 이동 · esc 닫기</span>
                                    <span className="tabular-nums">검색 결과 {total}건</span>
                                </p>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}
