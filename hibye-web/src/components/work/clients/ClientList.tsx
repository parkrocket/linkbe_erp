'use client';

import { Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useState, type FormEvent, type ReactNode } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Modal } from '@/components/leave/Modal';
import { Button } from '@/components/ui/Button';
import { EmptyState, NoResults } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Skeleton } from '@/components/ui/Skeleton';
import { TextField } from '@/components/ui/TextField';
import { apiFetch } from '@/lib/api';
import { useCanEdit } from '@/components/ui/CanEdit';
import { toast } from '@/components/ui/Feedback';
import { clientErrorText, CLIENT_KIND_LABEL, validateClientName, type ClientKind, type ClientRow } from '@/lib/clients';

const SELECT_CLASS =
    'rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft';

// 거래처 접속정보 공통 틀(피그마 '관리자PC_08_거래처_접속정보') — 제목·검색 / 왼쪽 업체 목록 | 오른쪽 상세(children)
// /work/clients·/work/clients/[id]가 같은 layout에서 이 틀을 써서, 업체를 바꿔도 목록은 다시 불러오지 않음
// 모바일(1024px 미만)은 목록 또는 상세 하나만 보임. 폭은 시안 비율(본문 1600 중 목록 440 = 27.5%, 최소 18rem)
const ListContext = createContext<{ refresh: () => void }>({ refresh: () => {} });
// 상세에서 업체 이름·별표·항목·첨부가 바뀌면 왼쪽 목록도 다시 받음
export const useClientListRefresh = () => useContext(ListContext).refresh;

export function ClientsShell({ children }: { children: ReactNode }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const router = useRouter();
    const pathname = usePathname();
    const selectedId = Number(pathname.split('/')[3]) || null;
    const [q, setQ] = useState('');
    const [kind, setKind] = useState('');
    const [applied, setApplied] = useState({ q: '', kind: '' });
    const [onlyStar, setOnlyStar] = useState(false);
    const [creating, setCreating] = useState(false);

    const params = new URLSearchParams();
    if (applied.q.trim()) params.set('q', applied.q.trim());
    if (applied.kind) params.set('kind', applied.kind);
    const list = useApiData<{ clients: ClientRow[] }>(`/api/work/clients?${params}`, undefined, 'GET');
    const all = list.state.status === 'ok' ? list.state.data.clients : null;
    const clients = all && onlyStar ? all.filter(c => c.starred) : all;

    const submit = (e: FormEvent) => {
        e.preventDefault();
        setApplied({ q, kind });
    };

    // 별표 켜기·끄기(회사 공용) — 저장 뒤 목록을 다시 받아 별표한 업체가 위로
    const [starBusy, setStarBusy] = useState(false);
    const [message, setMessage] = useState('');
    const toggleStar = async (c: ClientRow) => {
        setStarBusy(true);
        setMessage('');
        try {
            await apiFetch(`/api/work/clients/${c.id}/star`, { method: 'POST', body: { starred: !c.starred } });
            list.refresh();
        } catch (e) {
            setMessage(clientErrorText(e));
        }
        setStarBusy(false);
    };

    return (
        <ListContext.Provider value={{ refresh: list.refresh }}>
            <main className="flex w-full flex-1 flex-col gap-4 px-4 py-6 lg:gap-5 lg:px-10 lg:py-8">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">거래처 접속정보</h1>
                        <p className="mt-1.5 text-sm text-muted">비밀번호·메모를 보거나 복사하면 누가 언제 봤는지 기록이 남아요.</p>
                    </div>
                    {canEdit && (
                    <Button onClick={() => setCreating(true)}>
                        <Plus aria-hidden className="size-4" />
                        새 업체
                    </Button>
                    )}
                </div>

                <div className={`flex flex-wrap items-center justify-between gap-2 ${selectedId ? 'max-lg:hidden' : ''}`}>
                    <form onSubmit={submit} className="flex flex-wrap items-center gap-2" role="search" aria-label="업체 검색">
                        <input type="search" aria-label="검색어 (업체·항목 이름·주소·아이디·메모·첨부)" placeholder="업체·아이디·주소·메모 검색" maxLength={100} className={`${SELECT_CLASS} w-full sm:w-72`} value={q} onChange={e => setQ(e.target.value)} />
                        <select aria-label="구분" className={SELECT_CLASS} value={kind} onChange={e => setKind(e.target.value)}>
                            <option value="">전체 구분</option>
                            {(Object.keys(CLIENT_KIND_LABEL) as ClientKind[]).map(k => (
                                <option key={k} value={k}>
                                    {CLIENT_KIND_LABEL[k]}
                                </option>
                            ))}
                        </select>
                        <Button type="submit" className="bg-ink! hover:bg-ink/85!">
                            조회
                        </Button>
                    </form>
                    <div role="group" aria-label="보기" className="flex gap-2">
                        {([[true, '즐겨찾기'], [false, '전체']] as const).map(([star, label]) => (
                            <button
                                key={label}
                                type="button"
                                aria-pressed={onlyStar === star}
                                onClick={() => setOnlyStar(star)}
                                className={`rounded-full border px-3.5 py-2 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-primary ${
                                    onlyStar === star ? 'border-ink bg-ink text-white' : 'border-line-strong bg-white text-ink hover:bg-surface'
                                }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>

                {message && (
                    <p role="alert" className="rounded-lg bg-rejected-bg px-3 py-2.5 text-sm text-rejected-fg">
                        {message}
                    </p>
                )}

                <div className="grid items-start gap-4 lg:grid-cols-[minmax(18rem,27.5%)_minmax(0,1fr)] lg:gap-5">
                    <section aria-label="업체 목록" className={`min-w-0 rounded-(--radius-card) bg-white p-2 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto ${selectedId ? 'max-lg:hidden' : ''}`}>
                        {list.state.status === 'loading' && <Skeleton className="h-72 w-full" />}
                        {list.state.status === 'error' && <ErrorState onRetry={list.reload} />}
                        {clients &&
                            (clients.length ? (
                                <table className="w-full table-fixed text-left text-sm">
                                    <caption className="sr-only">업체 목록</caption>
                                    <thead className="text-xs text-muted [&_th]:bg-surface [&_th:first-child]:rounded-l-lg [&_th:last-child]:rounded-r-lg">
                                        <tr>
                                            <th scope="col" className="w-9 py-3 pl-2">
                                                <span className="sr-only">별표</span>
                                            </th>
                                            <th scope="col" className="px-2 py-3 font-medium">업체</th>
                                            <th scope="col" className="w-16 px-2 py-3 font-medium whitespace-nowrap">구분</th>
                                            <th scope="col" className="w-12 px-2 py-3 text-right font-medium whitespace-nowrap">항목</th>
                                            <th scope="col" className="w-14 px-2 py-3 pr-3 text-right font-medium whitespace-nowrap">첨부</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {clients.map(c => {
                                            const active = c.id === selectedId;
                                            return (
                                                <tr key={c.id} className={active ? 'bg-primary-soft' : 'hover:bg-surface'}>
                                                    <td className="rounded-l-lg py-1 pl-2">
                                                        <button
                                                            type="button"
                                                            aria-pressed={c.starred}
                                                            aria-label={`${c.name} 별표`}
                                                            title={c.starred ? '별표 끄기' : '별표 — 목록 위로 올리기'}
                                                            disabled={starBusy}
                                                            className={`rounded px-1.5 py-1 text-base leading-none hover:bg-line focus-visible:outline-2 focus-visible:outline-primary ${c.starred ? 'text-ink' : 'text-faint'}`}
                                                            onClick={() => toggleStar(c)}
                                                        >
                                                            {c.starred ? '★' : '☆'}
                                                        </button>
                                                    </td>
                                                    <td className="px-2 py-3">
                                                        <Link
                                                            href={`/work/clients/${c.id}`}
                                                            aria-current={active ? 'page' : undefined}
                                                            className={`block truncate font-semibold hover:underline ${active ? 'text-primary' : 'hover:text-primary'}`}
                                                        >
                                                            {c.name}
                                                        </Link>
                                                    </td>
                                                    <td className="px-2 py-3 whitespace-nowrap text-muted">{CLIENT_KIND_LABEL[c.kind]}</td>
                                                    <td className="px-2 py-3 text-right tabular-nums">{c.credentialCount}</td>
                                                    <td className="rounded-r-lg px-2 py-3 pr-3 text-right tabular-nums">{c.fileCount}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            ) : (
                                applied.q.trim() ? (
                                    <NoResults query={applied.q.trim()} onReset={() => (setQ(''), setKind(''), setApplied({ q: '', kind: '' }))} />
                                ) : (
                                    <EmptyState message={onlyStar ? '별표한 업체가 없어요' : '업체가 없어요'} />
                                )
                            ))}
                    </section>

                    <div className="min-w-0">{children}</div>
                </div>

                {creating && <ClientFormDialog onClose={() => setCreating(false)} onSaved={id => (list.refresh(), router.push(`/work/clients/${id}`))} />}
            </main>
        </ListContext.Provider>
    );
}

// /work/clients — 오른쪽에 업체를 고르라는 안내(모바일은 목록만 보이므로 숨김)
export function ClientsPlaceholder() {
    return (
        <div className="hidden rounded-(--radius-card) bg-white p-10 text-center text-sm text-muted lg:block">왼쪽에서 업체를 고르면 접속정보가 여기에 보여요.</div>
    );
}

// 업체 추가·이름 고치기 — client가 있으면 고치기
export function ClientFormDialog({
    client,
    onClose,
    onSaved,
}: {
    client?: { id: number; name: string; kind: ClientKind };
    onClose: () => void;
    onSaved: (id: number) => void;
}) {
    const [name, setName] = useState(client?.name ?? '');
    const [kind, setKind] = useState<ClientKind>(client?.kind ?? 'client');
    const [error, setError] = useState<string>();
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);

    const save = async () => {
        const found = validateClientName(name);
        setError(found);
        if (found) return;
        setBusy(true);
        setMessage('');
        try {
            const body = { kind, name: name.trim() };
            if (client) {
                await apiFetch(`/api/work/clients/${client.id}`, { method: 'POST', body });
                toast('저장했어요');
                onSaved(client.id);
            } else {
                const res = await apiFetch<{ id: number }>('/api/work/clients', { method: 'POST', body });
                toast('업체를 추가했어요');
                onSaved(res.id);
            }
            onClose();
        } catch (e) {
            setMessage(clientErrorText(e));
            setBusy(false);
        }
    };

    return (
        <Modal open title={client ? '거래처 수정' : '거래처 추가'} onClose={onClose} canClose={() => !busy}>
            {message && (
                <p role="alert" className="mb-3 rounded-lg bg-rejected-bg px-3 py-3.5 text-sm text-rejected-fg">
                    {message}
                </p>
            )}
            <div className="flex flex-col gap-4">
                {/* 시안(관리자PC_08-1): 업체명 | 구분 한 줄 */}
                <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
                    <TextField label="업체명" name="clientName" maxLength={100} value={name} error={error} onChange={e => setName(e.target.value)} />
                    <label className="flex flex-col gap-1 text-sm font-medium">
                        구분
                        <select className={SELECT_CLASS} value={kind} onChange={e => setKind(e.target.value as ClientKind)}>
                            {(Object.keys(CLIENT_KIND_LABEL) as ClientKind[]).map(k => (
                                <option key={k} value={k}>
                                    {CLIENT_KIND_LABEL[k]}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
                {!client && <p className="rounded-xl bg-primary-soft px-4 py-3 text-xs text-ink">저장한 뒤 오른쪽 상세의 &apos;+ 항목 추가&apos;로 접속 정보를 넣어요.</p>}
                <div className="grid grid-cols-2 gap-2">
                    <Button variant="secondary" disabled={busy} onClick={onClose}>
                        취소
                    </Button>
                    <Button disabled={busy} onClick={save}>
                        {busy ? '저장 중…' : '저장'}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
