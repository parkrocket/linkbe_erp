'use client';

import { ArrowUpRight, CalendarDays, Check, Clock3, House, LogOut, Menu, UserRound, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, Suspense, useContext, useState, type ReactNode } from 'react';
import { apiFetch } from '@/lib/api';
import { GlobalSearch } from './GlobalSearch';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { activeNavItem, isNavActive, type NavBadge, type NavGroup } from '@/lib/adminNav';

// 로그인 후 공통 틀(피그마 Page 2_최종 '관리자PC' 사이드바·Top Bar·관리자M 하단 탭)의 화면 쪽 조각
// 모바일(1024px 미만)은 사이드바를 서랍으로 — 상단 막대의 메뉴 버튼·하단 탭 '전체'가 같은 상태를 씀

const DrawerContext = createContext<{ open: boolean; setOpen: (v: boolean) => void }>({ open: false, setOpen: () => {} });

export function ShellProvider({ children }: { children: ReactNode }) {
    // 주소(usePathname)는 읽지 않음 — Suspense 밖이라 미리 그리기(cacheComponents)를 막음. 메뉴를 누르면 Sidebar가 닫음
    const [open, setOpen] = useState(false);
    return <DrawerContext.Provider value={{ open, setOpen }}>{children}</DrawerContext.Provider>;
}

export const SITE_URL = 'https://linkbe.kr';

// 로고 — Linkbe + 파란 점 + ADMIN 표시
export function ShellLogo({ dark = true }: { dark?: boolean }) {
    return (
        <Link href="/" className="flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-primary">
            <span className={`text-[22px] font-bold tracking-[-0.04em] ${dark ? 'text-white' : 'text-ink'}`}>
                Linkbe<span className="text-primary">.</span>
            </span>
            <span className={`inline-flex h-[18px] items-center rounded-full px-2 text-[11px] leading-none font-bold ${dark ? 'bg-white text-ink' : 'bg-ink text-white'}`}>ADMIN</span>
            <span className="sr-only">hibye 홈</span>
        </Link>
    );
}

type SidebarProps = { groups: NavGroup[]; badges: Record<NavBadge, number>; userName: string; userSub: string };

// 왼쪽 검은 사이드바 — 데스크톱은 고정, 모바일은 서랍
export function Sidebar({ groups, badges, userName, userSub }: SidebarProps) {
    const { open, setOpen } = useContext(DrawerContext);
    const pathname = usePathname();
    return (
        <>
            {open && <button type="button" aria-label="메뉴 닫기" onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-black/40 lg:hidden" />}
            <aside
                id="app-sidebar"
                aria-label="메뉴"
                className={`fixed inset-y-0 left-0 z-50 flex w-60 flex-col bg-sidebar px-4 pt-6 pb-4 transition-transform lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}
            >
                <div className="flex items-center justify-between pb-4 pl-2">
                    <ShellLogo />
                    <button type="button" onClick={() => setOpen(false)} aria-label="메뉴 닫기" className="rounded-md p-1 text-[#d4d4d8] hover:bg-white/10 lg:hidden">
                        <X className="size-5" aria-hidden />
                    </button>
                </div>
                <nav className="-mx-1 flex-1 overflow-y-auto px-1">
                    {groups.map(g => (
                        <div key={g.title} className="flex flex-col gap-0.5">
                            <p className="pt-2.5 pb-1 pl-3 text-[11px] font-semibold text-muted">{g.title}</p>
                            {g.items.map(item => {
                                const active = isNavActive(pathname, item);
                                const count = item.badge ? badges[item.badge] : 0;
                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        onClick={() => setOpen(false)}
                                        aria-current={active ? 'page' : undefined}
                                        className={`flex items-center gap-2.5 rounded-lg px-3 py-[5.5px] text-sm focus-visible:outline-2 focus-visible:outline-primary ${
                                            active ? 'bg-white/10 font-semibold text-white' : 'text-[#d4d4d8] hover:bg-white/5 hover:text-white'
                                        }`}
                                    >
                                        {/* 시안: 선택 메뉴는 파란 체크박스(흰 체크), 나머지는 빈 체크박스 */}
                                        <span aria-hidden className={`grid size-3.5 shrink-0 place-items-center rounded ${active ? 'bg-primary' : 'border-[1.5px] border-muted'}`}>
                                            {active && <Check className="size-2.5 text-white" strokeWidth={3.5} />}
                                        </span>
                                        <span className="flex-1">{item.label}</span>
                                        {count > 0 && (
                                            <span className={`rounded-full px-[7px] py-px text-[11px] font-semibold text-white ${item.badge === 'inquiries' ? 'bg-error' : item.badge === 'expense' ? 'bg-warning' : 'bg-primary'}`}>
                                                {count}
                                                <span className="sr-only">건 대기</span>
                                            </span>
                                        )}
                                    </Link>
                                );
                            })}
                        </div>
                    ))}
                </nav>
                <UserCard name={userName} sub={userSub} />
            </aside>
        </>
    );
}

// 사이드바 아래 내 정보 — 누르면 마이페이지·로그아웃
function UserCard({ name, sub }: { name: string; sub: string }) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const drawer = useContext(DrawerContext);
    const closeAll = () => {
        setOpen(false);
        drawer.setOpen(false);
    };
    const logout = async () => {
        // 쿠키 삭제는 API가 함 → 서버 컴포넌트를 다시 그려 소개 랜딩으로
        await apiFetch('/api/users/logout', { method: 'POST' }).catch(() => undefined);
        router.replace('/');
        router.refresh();
    };
    return (
        <div className="relative mt-3">
            {open && (
                <div role="menu" className="absolute right-0 bottom-full left-0 mb-2 rounded-xl bg-sidebar-card p-1 shadow-lg ring-1 ring-white/10">
                    <Link href="/mypage" role="menuitem" onClick={closeAll} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#d4d4d8] hover:bg-white/10 hover:text-white">
                        <UserRound className="size-4" aria-hidden />
                        마이페이지
                    </Link>
                    <button type="button" role="menuitem" onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#d4d4d8] hover:bg-white/10 hover:text-white">
                        <LogOut className="size-4" aria-hidden />
                        로그아웃
                    </button>
                </div>
            )}
            <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={open}
                onClick={() => setOpen(v => !v)}
                className="flex w-full items-center gap-2.5 rounded-xl bg-sidebar-card px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-primary"
            >
                <span aria-hidden className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">
                    {name.slice(0, 1)}
                </span>
                <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-white">{name}</span>
                    <span className="block truncate text-[11px] text-muted">{sub}</span>
                </span>
            </button>
        </div>
    );
}

// 위쪽 막대 — Slack 연결 표시(사이트 설정 권한자)·근태 신청·알림·웹사이트 보기 (모바일은 로고·메뉴 버튼)
export function TopBar({ slack }: { slack?: ReactNode }) {
    const { open, setOpen } = useContext(DrawerContext);
    return (
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-white px-4 sm:gap-3 lg:px-8">
            <button
                type="button"
                aria-label="메뉴 열기"
                aria-expanded={open}
                aria-controls="app-sidebar"
                onClick={() => setOpen(true)}
                className="-ml-1 rounded-lg p-2 text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-primary lg:hidden"
            >
                <Menu className="size-5" aria-hidden />
            </button>
            <div className="lg:hidden">
                <ShellLogo dark={false} />
            </div>
            {/* 통합 검색은 usePathname을 써서 Suspense 안에 (cacheComponents) */}
            <Suspense fallback={null}>
                <GlobalSearch />
            </Suspense>
            <div className="flex-1" />
            {slack}
            <Link href="/vaca" className="shrink-0 rounded-full bg-primary px-3 py-2 text-sm whitespace-nowrap sm:px-3.5 lg:px-[18px] lg:py-2.5 font-semibold text-white hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
                근태 신청
            </Link>
            {/* 알림 버튼은 화면 이동 때 건수를 다시 받으려고 usePathname → Suspense 안 */}
            <Suspense fallback={null}>
                <NotificationBell />
            </Suspense>
            <a
                href={SITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden items-center gap-1 rounded-full border border-line-strong bg-white px-3.5 py-2 text-sm font-semibold text-ink hover:bg-surface focus-visible:outline-2 focus-visible:outline-primary sm:flex"
            >
                웹사이트 보기
                <ArrowUpRight className="size-4" aria-hidden />
            </a>
        </header>
    );
}

// 메뉴 안의 여러 화면(개인결제·게시판·업무 설정 등) — 화면 위 탭
export function SectionTabs({ groups }: { groups: NavGroup[] }) {
    const pathname = usePathname();
    const item = activeNavItem(groups, pathname);
    if (!item?.tabs || item.tabs.length < 2) return null;
    // 가장 길게 맞는 탭 하나만 선택(/admin/recruit 와 /admin/recruit/applicants 가 같이 켜지지 않게)
    const current = item.tabs.filter(t => pathname === t.href || pathname.startsWith(`${t.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
    return (
        <nav aria-label={`${item.label} 메뉴`} className="px-4 pt-6 lg:px-10">
            <ul className="flex gap-1 overflow-x-auto border-b border-line">
                {item.tabs.map(t => {
                    const active = t.href === current;
                    return (
                        <li key={t.href}>
                            <Link
                                href={t.href}
                                aria-current={active ? 'page' : undefined}
                                className={`inline-block border-b-2 px-4 py-2.5 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-primary ${
                                    active ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink'
                                }`}
                            >
                                {t.label}
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}

// 모바일 하단 탭 — 홈·근태·일정·전체(사이드바 서랍)
export function MobileTabs() {
    const { setOpen } = useContext(DrawerContext);
    const pathname = usePathname();
    const tab = (href: string, label: string, Icon: typeof House) => {
        const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
        return (
            <Link href={href} aria-current={active ? 'page' : undefined} className={`flex flex-1 flex-col items-center gap-1 py-2 text-[11px] ${active ? 'font-semibold text-primary' : 'text-muted'}`}>
                <Icon className="size-5" aria-hidden />
                {label}
            </Link>
        );
    };
    return (
        <nav aria-label="빠른 메뉴" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
            {tab('/', '홈', House)}
            {tab('/vaca', '근태', Clock3)}
            {tab('/calendar', '일정', CalendarDays)}
            <button type="button" onClick={() => setOpen(true)} aria-controls="app-sidebar" className="flex flex-1 flex-col items-center gap-1 py-2 text-[11px] text-muted">
                <Menu className="size-5" aria-hidden />
                전체
            </button>
        </nav>
    );
}
