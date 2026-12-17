'use client';

import { ChevronDown, MoreHorizontal, Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import { useClearOnHide } from '@/lib/clearOnHide';
import { clientErrorText, CLIENT_KIND_LABEL, CREDENTIAL_GROUPS, credentialLines, logText, REVEAL_MS, splitServer, type ClientDetailData, type Credential, type CredentialLine, type GroupKey } from '@/lib/clients';
import { ClientFiles } from './ClientFiles';
import { ClientFormDialog, useClientListRefresh } from './ClientList';
import { ClientMemo } from './ClientMemo';
import { CredentialDialog } from './CredentialDialog';
import { useCanEdit } from '@/components/ui/CanEdit';
import { confirmDelete } from '@/components/ui/Feedback';
import { CredentialRow, LINE_GRID } from './CredentialRow';

// 접속정보 줄 정렬 — 이름 가나다순(숫자는 크기순: 2번 → 10번), 이름 없는 항목은 맨 뒤
const byLabel = (a: CredentialLine, b: CredentialLine) => {
    const x = a.credential.label;
    const y = b.credential.label;
    return x ? (y ? x.localeCompare(y, 'ko', { numeric: true }) : -1) : y ? 1 : 0; // 같은 이름(세트의 서버·관리자·DB)은 원래 순서 그대로(안정 정렬)
};
// 업체 안 찾기 — 평문 칸(이름·구분·아이디·주소·항목 메모)만. 비밀번호는 화면에 없어 찾지 않음
const matches = (l: CredentialLine, word: string) => !word || [l.label, l.part, l.loginId, l.addr, l.memo ?? '', l.credential.url].some(v => v.toLowerCase().includes(word));
// 탭: 전체·묶음별·메모·첨부·열람·변경 기록(시안 08)
type Tab = GroupKey | '' | 'set' | 'memo' | 'log';

// 업체 상세(피그마 '관리자PC_08' 오른쪽, 12-17 관리자 수정사항 반영) — 제목·항목 추가·⋯ / 업체 안 찾기 / 탭 / 표 머리 / 묶음별 접는 줄
// 왼쪽 목록·제목은 layout의 ClientsShell. 모바일에서는 이 상세만 보이고 '← 업체 목록'으로 돌아감
export function ClientDetail({ id }: { id: string }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const router = useRouter();
    const refreshList = useClientListRefresh();
    const valid = /^[1-9]\d{0,14}$/.test(id);
    const clientId = Number(id);
    // 잘못된 주소는 요청하지 않음. 404는 '찾을 수 없음' 화면(useApiData는 404를 일반 오류로 뭉뚱그려 직접 조회)
    const [state, setState] = useState<{ status: 'loading' } | { status: 'error' } | { status: 'missing' } | { status: 'ok'; data: ClientDetailData }>({ status: 'loading' });
    const load = useCallback(async (): Promise<typeof state | null> => {
        try {
            return { status: 'ok', data: await apiFetch<ClientDetailData>(`/api/work/clients/${clientId}`) };
        } catch (e) {
            if (e instanceof ApiError && e.status === 401) {
                router.replace('/login?redirect=/work/clients');
                return null;
            }
            return { status: e instanceof ApiError && e.status === 404 ? 'missing' : 'error' };
        }
    }, [clientId, router]);
    useEffect(() => {
        if (!valid) return;
        let active = true; // 화면을 떠난 뒤 도착한 응답은 무시
        load().then(next => active && next && setState(next));
        return () => {
            active = false;
        };
    }, [valid, load]);
    // 바뀐 뒤: 상세와 왼쪽 목록(이름·항목·첨부 수) 모두 새로
    const refresh = () => {
        void load().then(next => next && setState(next));
        refreshList();
    };
    const reload = () => {
        setState({ status: 'loading' });
        refresh();
    };
    const [dialog, setDialog] = useState<'new' | Credential | 'client' | null>(null);
    const [message, setMessage] = useState('');
    const [menu, setMenu] = useState(false);
    const [legacy, setLegacy] = useState<string | null>(null); // 예전 메모 평문 — state에만, 접기·화면 이동·탭 숨김 시 지움
    const [legacyBusy, setLegacyBusy] = useState(false);
    const clearLegacy = useCallback(() => setLegacy(null), []);
    useClearOnHide(clearLegacy);
    // 화면을 떠나면(숨긴 Activity로 보관돼도) 항목 추가·고치기 팝업을 닫아 입력 중인 비밀번호·메모를 버림
    // 탭 숨김에는 닫지 않음 — 다른 창에서 비밀번호를 복사해 오는 중일 수 있음
    useEffect(() => () => setDialog(null), []);
    const [find, setFind] = useState('');
    const [tab, setTab] = useState<Tab>('');
    const [closed, setClosed] = useState<Set<GroupKey>>(new Set());

    if (!valid || state.status === 'missing') return <Missing />;
    if (state.status === 'loading') return <Skeleton className="h-96 w-full" />;
    if (state.status === 'error') return <ErrorState onRetry={reload} />;

    const { client, credentials, files, logs } = state.data;
    const word = find.trim().toLowerCase();
    const lines = credentials.flatMap(credentialLines).sort(byLabel);
    const counts = new Map(CREDENTIAL_GROUPS.map(g => [g.key, lines.filter(l => l.group === g.key).length]));
    const shown = lines.filter(l => (!tab || tab === l.group) && matches(l, word));
    const groups = CREDENTIAL_GROUPS.map(g => ({ ...g, items: shown.filter(l => l.group === g.key) })).filter(g => g.items.length);
    const allOpen = groups.every(g => !closed.has(g.key));
    const toggle = (k: GroupKey) =>
        setClosed(prev => {
            const next = new Set(prev);
            if (next.has(k)) next.delete(k);
            else next.add(k);
            return next;
        });
    const lastUpdated = credentials.reduce((max, c) => (c.updatedAt > max ? c.updatedAt : max), '');
    const memoCount = files.length + (client.memo ? 1 : 0) + (client.hasLegacyMemo ? 1 : 0);
    const listTab = tab !== 'memo' && tab !== 'log' && tab !== 'set';
    // 세트 보기(시안 [확정] 세트보기): 세트마다 카드 — 이름순, 찾기는 세트 안 줄 중 하나라도 맞으면
    const sets = credentials
        .filter(c => c.kind === 'site')
        .map(c => ({ c, lines: credentialLines(c) }))
        .filter(s => !word || s.lines.some(l => matches(l, word)))
        .sort((a, b) => (a.c.label || '').localeCompare(b.c.label || '', 'ko', { numeric: true }));
    const setCount = credentials.filter(c => c.kind === 'site').length;
    // 전체 보기의 '세트 · 이름 ↗' — 세트 보기로 가서 그 세트 카드로
    const openSet = (id: number) => {
        setTab('set');
        requestAnimationFrame(() => document.getElementById(`client-set-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    };

    const showLegacy = async () => {
        setLegacyBusy(true);
        setMessage('');
        try {
            const res = await apiFetch<{ value: string | null }>(`/api/work/clients/${clientId}/legacy-memo/reveal`, { method: 'POST', body: { action: 'view' } });
            if (res.value === null) setMessage('예전 메모를 읽을 수 없어요. 암호화 키를 확인해 주세요.');
            else if (document.visibilityState !== 'hidden') setLegacy(res.value); // 응답 전에 탭이 숨겨졌으면 두지 않음
        } catch (e) {
            setMessage(clientErrorText(e));
        }
        setLegacyBusy(false);
    };

    const removeCredential = async (c: Credential) => {
        if (!(await confirmDelete({ title: `'${c.label || '(이름 없음)'}' 항목을 삭제할까요? 되돌릴 수 없어요.` }))) return;
        setMessage('');
        try {
            await apiFetch(`/api/work/clients/${clientId}/credentials/${c.id}`, { method: 'DELETE' });
            refresh();
        } catch (e) {
            setMessage(clientErrorText(e));
        }
    };

    const removeClient = async () => {
        setMenu(false);
        if (!(await confirmDelete({ title: `'${client.name}' 업체를 삭제할까요?\n항목·첨부가 모두 지워져요(기록은 남아요)` }))) return;
        setMessage('');
        try {
            await apiFetch(`/api/work/clients/${clientId}`, { method: 'DELETE' });
            refreshList();
            router.push('/work/clients');
        } catch (e) {
            setMessage(clientErrorText(e));
        }
    };

    // 시안 탭: 검은 칸(고른 것) · 회색 칸, 이름 옆 건수
    const chip = (active: boolean) =>
        `rounded-lg px-2.5 py-1.5 text-xs font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-primary ${active ? 'bg-ink text-white' : 'bg-surface text-ink hover:bg-line'}`;

    return (
        <div className="flex flex-col gap-4 lg:gap-5">
            <Link href="/work/clients" className="text-sm text-muted hover:text-ink hover:underline lg:hidden">
                ← 업체 목록
            </Link>

            {message && (
                <p role="alert" className="rounded-lg bg-rejected-bg px-3 py-2.5 text-sm text-rejected-fg">
                    {message}
                </p>
            )}

            <section aria-labelledby="client-credentials" className="rounded-(--radius-card) bg-white p-5 lg:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h2 id="client-credentials" className="flex flex-wrap items-center gap-2 text-xl font-bold">
                            {client.name}
                            {client.kind === 'own' && <span className="rounded-full border border-line-strong px-2.5 py-0.5 text-xs font-medium">{CLIENT_KIND_LABEL[client.kind]}</span>}
                        </h2>
                        <p className="mt-1 text-xs text-muted">
                            접속 정보 {credentials.length}개{lastUpdated && ` · 마지막 수정 ${lastUpdated.slice(5, 10).replace('-', '/')}`}
                        </p>
                    </div>
                    {canEdit && (
                        <div className="relative flex items-center gap-1.5">
                            <Button variant="secondary" className="rounded-lg! px-3! py-1.5! text-xs!" onClick={() => setDialog('new')}>
                                + 항목 추가
                            </Button>
                            <button type="button" aria-label="업체 메뉴" aria-expanded={menu} onClick={() => setMenu(v => !v)} className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink">
                                <MoreHorizontal aria-hidden className="size-4" />
                            </button>
                            {menu && (
                                <div role="menu" className="absolute top-full right-0 z-10 mt-1 w-36 rounded-xl border border-line bg-white p-1 text-sm shadow-lg">
                                    <button type="button" role="menuitem" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-surface" onClick={() => (setMenu(false), setDialog('client'))}>
                                        업체 고치기
                                    </button>
                                    <button type="button" role="menuitem" className="block w-full rounded-lg px-3 py-2 text-left text-rejected-fg hover:bg-surface" onClick={removeClient}>
                                        업체 삭제
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <label className="mt-4 flex items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2.5 focus-within:border-primary focus-within:outline-2 focus-within:outline-primary-soft">
                    <Search aria-hidden className="size-3.5 text-faint" />
                    <input type="search" aria-label="이 업체 안에서 찾기" placeholder="이 업체 안에서 찾기 (예: FTP, 가비아)" maxLength={100} value={find} onChange={e => setFind(e.target.value)} className="w-full bg-transparent text-sm outline-none" />
                </label>
                <div role="group" aria-label="보기" className="mt-3 flex flex-wrap gap-1.5">
                    <button type="button" aria-pressed={tab === ''} onClick={() => setTab('')} className={chip(tab === '')}>
                        전체 {lines.length}
                    </button>
                    {setCount > 0 && (
                        <button type="button" aria-pressed={tab === 'set'} onClick={() => setTab(tab === 'set' ? '' : 'set')} className={chip(tab === 'set')}>
                            세트 {setCount}
                        </button>
                    )}
                    {CREDENTIAL_GROUPS.filter(g => counts.get(g.key)).map(g => (
                        <button key={g.key} type="button" aria-pressed={tab === g.key} onClick={() => setTab(tab === g.key ? '' : g.key)} className={chip(tab === g.key)}>
                            {g.tab} {counts.get(g.key)}
                        </button>
                    ))}
                    <button type="button" aria-pressed={tab === 'memo'} onClick={() => setTab('memo')} className={chip(tab === 'memo')}>
                        메모 · 첨부 {memoCount}
                    </button>
                    <button type="button" aria-pressed={tab === 'log'} onClick={() => setTab('log')} className={chip(tab === 'log')}>
                        열람 · 변경 기록
                    </button>
                </div>

                {listTab && (
                    <>
                        <div className="mt-4 flex items-center justify-between gap-2 text-xs text-muted">
                            <span>비밀번호는 보기 · 복사하면 기록이 남고, 보기는 {REVEAL_MS / 1000}초 뒤 다시 가려져요.</span>
                            {groups.length > 1 && (
                                <button type="button" className="shrink-0 font-semibold text-primary hover:underline" onClick={() => setClosed(allOpen ? new Set(groups.map(g => g.key)) : new Set())}>
                                    {allOpen ? '모두 접기' : '모두 펼치기'}
                                </button>
                            )}
                        </div>
                        {lines.length === 0 ? (
                            <EmptyState message="등록된 항목이 없어요." />
                        ) : groups.length === 0 ? (
                            <EmptyState message="찾는 항목이 없어요." />
                        ) : (
                            <>
                                <div aria-hidden className={`mt-2 hidden rounded-lg bg-surface px-3.5 py-2.5 text-xs text-muted ${LINE_GRID}`}>
                                    <span>항목</span>
                                    <span>아이디</span>
                                    <span>비밀번호</span>
                                    <span>주소 · 호스트</span>
                                    <span>메모</span>
                                    <span />
                                </div>
                                <div className="mt-1 flex flex-col">
                                    {groups.map(g => {
                                        const open = !closed.has(g.key);
                                        return (
                                            <div key={g.key} className="border-b border-line last:border-0">
                                                <button
                                                    type="button"
                                                    aria-expanded={open}
                                                    onClick={() => toggle(g.key)}
                                                    className="flex w-full items-center gap-2 py-3 text-left text-sm font-bold focus-visible:outline-2 focus-visible:outline-primary"
                                                >
                                                    <ChevronDown aria-hidden className={`size-4 transition-transform ${open ? '' : '-rotate-90'}`} />
                                                    {g.label}
                                                    <span className="rounded-md bg-surface px-1.5 text-[11px] font-semibold text-muted">{g.items.length}</span>
                                                    {!open && <span className="ml-auto truncate text-xs font-normal text-faint">{[...new Set(g.items.map(l => l.label))].join(' · ')}</span>}
                                                </button>
                                                {open && (
                                                    <ul className="flex flex-col gap-1.5 pb-3">
                                                        {g.items.map(l => (
                                                            <CredentialRow
                                                                key={`${l.key}-${l.credential.updatedAt}`}
                                                                clientId={clientId}
                                                                line={l}
                                                                onEdit={() => setDialog(l.credential)}
                                                                onDelete={() => removeCredential(l.credential)}
                                                                onOpenSet={() => openSet(l.credential.id)}
                                                            />
                                                        ))}
                                                    </ul>
                                                )}
                                            </div>
                                        );
                                    })}
                                    {/* 시안: 맨 아래 '기타 (메모 · 첨부)' — 누르면 메모 · 첨부 탭 */}
                                    {!tab && memoCount > 0 && (
                                        <button type="button" onClick={() => setTab('memo')} className="flex w-full items-center gap-2 py-3 text-left text-sm font-bold focus-visible:outline-2 focus-visible:outline-primary">
                                            <ChevronDown aria-hidden className="size-4 -rotate-90" />
                                            기타 (메모 · 첨부)
                                            <span className="rounded-md bg-surface px-1.5 text-[11px] font-semibold text-muted">{memoCount}</span>
                                            <span className="ml-auto truncate text-xs font-normal text-faint">{[client.memo && '업체 메모', files.length && `첨부 ${files.length}개`, client.hasLegacyMemo && '예전 메모'].filter(Boolean).join(' · ')}</span>
                                        </button>
                                    )}
                                </div>
                            </>
                        )}
                    </>
                )}

                {tab === 'set' && (
                    <>
                        <div className="mt-4 flex items-center gap-2 border-b border-line pb-3 text-sm font-bold">
                            <ChevronDown aria-hidden className="size-4" />
                            세트
                            <span className="rounded-md bg-surface px-1.5 text-[11px] font-semibold text-muted">{sets.length}</span>
                        </div>
                        {sets.length === 0 ? (
                            <EmptyState message="찾는 세트가 없어요." />
                        ) : (
                            <div className="mt-3 flex flex-col gap-3">
                                {sets.map(({ c, lines: rows }) => (
                                    <section key={`${c.id}-${c.updatedAt}`} id={`client-set-${c.id}`} aria-label={`세트 ${c.label}`} className="scroll-mt-24 rounded-xl border border-line p-2">
                                        <div className="flex flex-wrap items-center gap-2 px-2.5 py-2">
                                            <span className="rounded bg-primary-soft px-1.5 py-0.5 text-[11px] font-semibold text-primary">세트</span>
                                            <b className="text-sm">{c.label || '(이름 없음)'}</b>
                                            {c.url && <span className="text-xs text-faint">{splitServer(c.url).host}</span>}
                                            {c.hasMemo && <span className="ml-auto max-w-[50%] truncate text-xs text-faint" title={c.memo ?? ''}>{c.memoUnreadable ? '메모를 읽을 수 없어요' : c.memo}</span>}
                                        </div>
                                        <ul className="flex flex-col gap-1.5">
                                            {rows.map(l => (
                                                <CredentialRow key={l.key} clientId={clientId} line={l} inSet onEdit={() => setDialog(c)} onDelete={() => removeCredential(c)} />
                                            ))}
                                        </ul>
                                    </section>
                                ))}
                            </div>
                        )}
                    </>
                )}

                {tab === 'memo' && (
                    <div className="mt-4 flex flex-col gap-4">
                        <ClientMemo clientId={clientId} memo={client.memo} unreadable={client.memoUnreadable} onChanged={refresh} />
                        <ClientFiles clientId={clientId} files={files} onChanged={refresh} />
                        {client.hasLegacyMemo && (
                            <section aria-labelledby="client-legacy" className="rounded-xl border border-line p-4">
                                <h3 id="client-legacy" className="mb-2 text-sm font-bold">
                                    예전 메모
                                </h3>
                                {client.legacyMemoUnreadable ? (
                                    <p className="text-sm text-rejected-fg">읽을 수 없어요. 암호화 키를 확인해 주세요.</p>
                                ) : legacy === null ? (
                                    <Button variant="secondary" disabled={legacyBusy} onClick={showLegacy}>
                                        {legacyBusy ? '불러오는 중…' : '예전 메모 보기'}
                                    </Button>
                                ) : (
                                    <div>
                                        <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-surface p-3 font-sans text-sm">{legacy}</pre>
                                        <Button variant="secondary" className="mt-2" onClick={() => setLegacy(null)}>
                                            접기
                                        </Button>
                                    </div>
                                )}
                            </section>
                        )}
                    </div>
                )}

                {tab === 'log' &&
                    (logs.length ? (
                        <ul className="mt-4 divide-y divide-line rounded-lg border border-line text-sm">
                            {logs.slice(0, 50).map((l, i) => (
                                <li key={i} className="flex flex-wrap gap-x-3 px-3 py-2">
                                    <span className="tabular-nums text-muted">{l.createdAt.slice(0, 16)}</span>
                                    <span>{logText(l)}</span>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="mt-4 text-sm text-muted">기록이 없어요.</p>
                    ))}

                {/* 시안 문구 — 직원을 비활성으로 바꾸면 requireAuth가 요청마다 상태를 확인해 다음 요청부터 막음 */}
                <p className="mt-4 rounded-xl bg-pending-bg px-4 py-3 text-[13px] text-pending-fg">&quot;보기&quot;를 누르면 누가 언제 봤는지 기록됩니다. 퇴사자 계정은 즉시 차단돼요.</p>
            </section>

            {(dialog === 'new' || (dialog && typeof dialog === 'object')) && (
                <CredentialDialog clientId={clientId} credential={dialog === 'new' ? undefined : dialog} onClose={() => setDialog(null)} onChanged={refresh} />
            )}
            {dialog === 'client' && <ClientFormDialog client={client} onClose={() => setDialog(null)} onSaved={refresh} />}
        </div>
    );
}

function Missing() {
    return (
        <div className="rounded-(--radius-card) bg-white p-6">
            <EmptyState message="업체를 찾을 수 없어요." />
            <Link href="/work/clients" className="block text-center text-sm text-primary hover:underline">
                업체 목록으로
            </Link>
        </div>
    );
}
