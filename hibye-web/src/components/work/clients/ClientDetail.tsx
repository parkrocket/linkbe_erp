'use client';

import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import { useClearOnHide } from '@/lib/clearOnHide';
import { clientErrorText, CLIENT_KIND_LABEL, CREDENTIAL_KIND_LABEL, logText, REVEAL_MS, type ClientDetailData, type Credential, type CredentialKind } from '@/lib/clients';
import { ClientFiles } from './ClientFiles';
import { ClientFormDialog, useClientListRefresh } from './ClientList';
import { ClientMemo } from './ClientMemo';
import { CredentialDialog } from './CredentialDialog';
import { useCanEdit } from '@/components/ui/CanEdit';
import { confirmDelete } from '@/components/ui/Feedback';
import { CredentialRow } from './CredentialRow';

// 접속정보 항목 정렬 — 이름 가나다순(숫자는 크기순: 2번 → 10번), 이름 없는 항목은 맨 뒤
const byLabel = (a: Credential, b: Credential) => (a.label ? (b.label ? a.label.localeCompare(b.label, 'ko', { numeric: true }) : -1) : b.label ? 1 : 0);
// 묶음 순서 = 종류 표 순서(호스팅 세트·FTP·사이트 관리자·호스팅·DB·메일·기타)
const KINDS = Object.keys(CREDENTIAL_KIND_LABEL) as CredentialKind[];
// 업체 안 찾기 — 평문 칸(이름·주소·아이디·세트 칸·항목 메모)만. 비밀번호는 화면에 없어 찾지 않음
const matches = (c: Credential, word: string) =>
    !word || [c.label, c.url, c.loginId, c.adminUrl, c.adminId, c.dbHost, c.dbName, c.dbId, c.memo ?? ''].some(v => v.toLowerCase().includes(word));

// 업체 상세(피그마 '관리자PC_08' 오른쪽) — 제목·버튼 / 업체 안 찾기·종류 칩 / 종류별 접는 묶음 / 예전 메모·첨부·메모·최근 기록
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
    const [legacy, setLegacy] = useState<string | null>(null); // 예전 메모 평문 — state에만, 접기·화면 이동·탭 숨김 시 지움
    const [legacyBusy, setLegacyBusy] = useState(false);
    const clearLegacy = useCallback(() => setLegacy(null), []);
    useClearOnHide(clearLegacy);
    // 화면을 떠나면(숨긴 Activity로 보관돼도) 항목 추가·고치기 팝업을 닫아 입력 중인 비밀번호·메모를 버림
    // 탭 숨김에는 닫지 않음 — 다른 창에서 비밀번호를 복사해 오는 중일 수 있음
    useEffect(() => () => setDialog(null), []);
    // 업체 안 찾기·종류 칩·접은 묶음
    const [find, setFind] = useState('');
    const [kindFilter, setKindFilter] = useState<CredentialKind | ''>('');
    const [closed, setClosed] = useState<Set<CredentialKind>>(new Set());

    if (!valid || state.status === 'missing') return <Missing />;
    if (state.status === 'loading') return <Skeleton className="h-96 w-full" />;
    if (state.status === 'error') return <ErrorState onRetry={reload} />;

    const { client, credentials, files, logs } = state.data;
    const word = find.trim().toLowerCase();
    const counts = new Map(KINDS.map(k => [k, credentials.filter(c => c.kind === k).length]));
    const shown = [...credentials].filter(c => (!kindFilter || c.kind === kindFilter) && matches(c, word)).sort(byLabel);
    const groups = KINDS.map(k => ({ kind: k, items: shown.filter(c => c.kind === k) })).filter(g => g.items.length);
    const allOpen = groups.every(g => !closed.has(g.kind));
    const toggle = (k: CredentialKind) =>
        setClosed(prev => {
            const next = new Set(prev);
            if (next.has(k)) next.delete(k);
            else next.add(k);
            return next;
        });
    const lastUpdated = credentials.reduce((max, c) => (c.updatedAt > max ? c.updatedAt : max), '');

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

    const chip = (active: boolean) =>
        `rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-primary ${active ? 'bg-ink text-white' : 'bg-surface text-ink hover:bg-line'}`;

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
                            <span className="rounded-full border border-line-strong px-2.5 py-0.5 text-xs font-medium">{CLIENT_KIND_LABEL[client.kind]}</span>
                        </h2>
                        <p className="mt-1 text-xs text-muted">
                            접속 정보 {credentials.length}개{lastUpdated && ` · 마지막 수정 ${lastUpdated.slice(5, 10).replace('-', '/')}`}
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {canEdit && (
                        <Button variant="secondary" className="px-3.5 py-2" onClick={() => setDialog('new')}>
                            + 항목 추가
                        </Button>
                        )}
                        {canEdit && (
                        <Button variant="secondary" className="px-3.5 py-2" onClick={() => setDialog('client')}>
                            업체 고치기
                        </Button>
                        )}
                        {canEdit && (
                        <Button variant="ghost" className="px-3 py-2 text-rejected-fg" onClick={removeClient}>
                            업체 삭제
                        </Button>
                        )}
                    </div>
                </div>

                <input
                    type="search"
                    aria-label="이 업체 안에서 찾기"
                    placeholder="이 업체 안에서 찾기 (예: FTP, 가비아)"
                    maxLength={100}
                    value={find}
                    onChange={e => setFind(e.target.value)}
                    className="mt-4 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft"
                />
                <div role="group" aria-label="종류" className="mt-3 flex flex-wrap gap-1.5">
                    <button type="button" aria-pressed={!kindFilter} onClick={() => setKindFilter('')} className={chip(!kindFilter)}>
                        전체 {credentials.length}
                    </button>
                    {KINDS.filter(k => counts.get(k)).map(k => (
                        <button key={k} type="button" aria-pressed={kindFilter === k} onClick={() => setKindFilter(kindFilter === k ? '' : k)} className={chip(kindFilter === k)}>
                            {CREDENTIAL_KIND_LABEL[k]} {counts.get(k)}
                        </button>
                    ))}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 text-xs text-muted">
                    <span>비밀번호는 평소 가려져 있고, 보기·복사하면 기록이 남아요. 보기는 {REVEAL_MS / 1000}초 뒤 다시 가려져요.</span>
                    {groups.length > 1 && (
                        <button type="button" className="shrink-0 font-semibold text-primary hover:underline" onClick={() => setClosed(allOpen ? new Set(groups.map(g => g.kind)) : new Set())}>
                            {allOpen ? '모두 접기' : '모두 펼치기'}
                        </button>
                    )}
                </div>

                {credentials.length === 0 ? (
                    <EmptyState message="등록된 항목이 없어요." />
                ) : groups.length === 0 ? (
                    <EmptyState message="찾는 항목이 없어요." />
                ) : (
                    <div className="mt-2 flex flex-col">
                        {groups.map(g => {
                            const open = !closed.has(g.kind);
                            return (
                                <div key={g.kind} className="border-b border-line last:border-0">
                                    <button
                                        type="button"
                                        aria-expanded={open}
                                        onClick={() => toggle(g.kind)}
                                        className="flex w-full items-center gap-2 py-3 text-left text-[15px] font-bold focus-visible:outline-2 focus-visible:outline-primary"
                                    >
                                        <ChevronDown aria-hidden className={`size-4 transition-transform ${open ? '' : '-rotate-90'}`} />
                                        {CREDENTIAL_KIND_LABEL[g.kind]}
                                        <span className="rounded-md bg-surface px-1.5 text-xs font-semibold text-muted">{g.items.length}</span>
                                    </button>
                                    {open && (
                                        <ul className="flex flex-col gap-2 pb-4">
                                            {g.items.map(c => (
                                                <CredentialRow key={`${c.id}-${c.updatedAt}`} clientId={clientId} credential={c} onEdit={() => setDialog(c)} onDelete={() => removeCredential(c)} />
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}

                <p className="mt-4 rounded-xl bg-pending-bg px-4 py-3 text-[13px] text-pending-fg">&quot;보기&quot;·&quot;복사&quot;를 누르면 누가 언제 봤는지 기록돼요.</p>
            </section>

            {client.hasLegacyMemo && (
                <section aria-labelledby="client-legacy" className="rounded-(--radius-card) bg-white p-5 lg:p-6">
                    <h2 id="client-legacy" className="mb-2 text-lg font-bold">
                        예전 메모
                    </h2>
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

            <ClientFiles clientId={clientId} files={files} onChanged={refresh} />

            <ClientMemo clientId={clientId} memo={client.memo} unreadable={client.memoUnreadable} onChanged={refresh} />

            <section aria-labelledby="client-logs" className="rounded-(--radius-card) bg-white p-5 lg:p-6">
                <h2 id="client-logs" className="mb-2 text-lg font-bold">
                    최근 기록
                </h2>
                {logs.length ? (
                    <ul className="divide-y divide-line rounded-lg border border-line text-sm">
                        {logs.slice(0, 30).map((l, i) => (
                            <li key={i} className="flex flex-wrap gap-x-3 px-3 py-2">
                                <span className="tabular-nums text-muted">{l.createdAt.slice(0, 16)}</span>
                                <span>{logText(l)}</span>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="text-sm text-muted">기록이 없어요.</p>
                )}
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
