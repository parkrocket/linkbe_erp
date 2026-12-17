'use client';

import { Pencil, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useClearOnHide } from '@/lib/clearOnHide';
import { useCanEdit } from '@/components/ui/CanEdit';
import { clientErrorText, isLongMemo, isWebUrl, maskedLabel, REVEAL_MS, type CredentialLine, type SecretField } from '@/lib/clients';

// 가리는 칸은 비밀번호들뿐 — 메모는 화면에 바로 보임(11-04)
type Action = 'view' | 'copy';
const UNREADABLE = '저장된 값을 읽을 수 없어요. 암호화 키를 확인해 주세요.';

// 표 칸 너비(피그마 '관리자PC_08' 항목 212 · 아이디 202 · 비밀번호 202 · 주소·호스트 185 · 메모 231 · 복사) — 머리줄과 같이 씀
export const LINE_GRID = 'lg:grid lg:grid-cols-[212fr_162fr_162fr_265fr_265fr_88px] lg:items-start lg:gap-3';

// 표 한 줄(시안 08) — 평문은 '보기' 응답만 React state에 두고 30초 뒤·화면을 떠나거나 탭이 숨겨지면 지움 (저장소·주소·콘솔에 남기지 않음)
// inSet: 세트 보기 카드 안(이름은 '서버 (SFTP)'처럼 짧게, 메모는 카드 머리) · onOpenSet: 전체 보기에서 '세트 · 이름 ↗'을 누르면
export function CredentialRow({ clientId, line, onEdit, onDelete, inSet = false, onOpenSet }: { clientId: number; line: CredentialLine; onEdit: () => void; onDelete: () => void; inSet?: boolean; onOpenSet?: () => void }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 고치기·삭제 숨김
    const c = line.credential;
    const [plain, setPlain] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [memoOpen, setMemoOpen] = useState(false);
    const timer = useRef<number | undefined>(undefined);
    const mounted = useRef(true);

    // 화면을 떠나거나(숨긴 Activity로 보관돼도 state는 남으므로) 탭이 숨겨지면 평문·타이머 모두 지움
    const clearPlain = useCallback(() => {
        window.clearTimeout(timer.current);
        setPlain(null);
    }, []);
    useClearOnHide(clearPlain);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    // 서버가 기록을 남긴 뒤에만 값을 줌 — 실패하면 값 없음
    const reveal = (field: SecretField, action: Action) =>
        apiFetch<{ value: string | null }>(`/api/work/clients/${clientId}/credentials/${c.id}/reveal`, { method: 'POST', body: { field, action } });

    const view = async () => {
        if (!line.field) return;
        if (plain !== null) return clearPlain();
        setBusy(true);
        setNotice('');
        try {
            const res = await reveal(line.field, 'view');
            if (res.value === null) return setNotice(UNREADABLE);
            // 응답이 오기 전에 화면을 떠났거나 탭이 숨겨졌으면 값도 타이머도 두지 않음
            if (!mounted.current || document.visibilityState === 'hidden') return;
            window.clearTimeout(timer.current);
            setPlain(res.value);
            timer.current = window.setTimeout(clearPlain, REVEAL_MS);
            setNotice(`${REVEAL_MS / 1000}초 뒤 다시 가려져요`);
        } catch (e) {
            setNotice(clientErrorText(e));
        } finally {
            setBusy(false);
        }
    };

    const write = async (text: string) => {
        try {
            await navigator.clipboard.writeText(text);
            setNotice('복사했어요');
        } catch {
            setNotice('복사하지 못했어요. 보기로 확인해서 직접 복사해 주세요.');
        }
    };

    // 복사: 비밀번호가 있으면 비밀번호(기록 남김, 값은 클립보드에만), 없으면 아이디
    const copy = async () => {
        if (!line.field) return line.loginId ? write(line.loginId) : undefined;
        setBusy(true);
        setNotice('');
        try {
            const res = await reveal(line.field, 'copy');
            if (res.value === null) setNotice(UNREADABLE);
            else await write(res.value);
        } catch (e) {
            setNotice(clientErrorText(e));
        } finally {
            setBusy(false);
        }
    };

    // 세트 보기에서는 세트 메모를 카드 머리에 두므로 줄에서는 뺌
    const memo = inSet ? '' : (line.memo ?? '');
    const memoLong = memo.split('\n').length > 2 || isLongMemo(memo) || memo.length > 80;
    const name = inSet ? line.part : line.label;
    const canCopy = Boolean(line.field || line.loginId);

    return (
        <li className="group rounded-lg bg-surface/70 px-3.5 py-3 text-[13px]">
            <div className={`flex flex-col gap-1 ${LINE_GRID}`}>
                <div className="flex min-w-0 flex-col items-start">
                    {canEdit ? (
                        <button type="button" onClick={onEdit} title="고치기" className="max-w-full text-left text-sm font-bold break-words hover:text-primary hover:underline">
                            {name}
                        </button>
                    ) : (
                        <p className="text-sm font-bold break-words">{name}</p>
                    )}
                    {/* 전체 보기의 세트 줄: 이름 아래 '세트 · 세트 이름 ↗' — 누르면 세트 보기로(시안 카테고리보기) */}
                    {!inSet && c.kind === 'site' && onOpenSet && (
                        <button type="button" onClick={onOpenSet} className="mt-1 inline-flex items-center gap-0.5 rounded bg-primary-soft px-1.5 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/15">
                            세트 · {c.label || '(이름 없음)'} <span aria-hidden>↗</span>
                        </button>
                    )}
                </div>
                <Cell name="아이디">{line.loginId || '—'}</Cell>
                <Cell name="비밀번호">
                    {line.field ? (
                        <span className="flex min-w-0 items-center gap-2">
                            {plain === null ? (
                                <span className="font-mono tracking-[0.12em]">
                                    <span aria-hidden>{maskedLabel}</span>
                                    <span className="sr-only">가려짐</span>
                                </span>
                            ) : (
                                <span className="truncate font-mono">{plain}</span>
                            )}
                            <button type="button" disabled={busy} onClick={view} className="shrink-0 text-muted hover:text-ink disabled:opacity-50">
                                {plain === null ? '보기' : '가리기'}
                            </button>
                        </span>
                    ) : (
                        '—'
                    )}
                </Cell>
                <Cell name="주소·호스트">{line.addr ? isWebUrl(line.addr) ? <a href={line.addr} target="_blank" rel="noopener noreferrer" className="hover:text-primary hover:underline">{line.addr.replace(/^https?:\/\//, '')}</a> : line.addr : '—'}</Cell>
                <Cell name="메모">
                    {c.memoUnreadable && line.memo === null && c.hasMemo ? (
                        <span className="text-rejected-fg">{UNREADABLE}</span>
                    ) : memo ? (
                        memoLong ? (
                            <button type="button" aria-expanded={memoOpen} onClick={() => setMemoOpen(v => !v)} title={memoOpen ? '접기' : '펼치기'} className="block max-w-full text-left hover:text-ink">
                                <span className={`whitespace-pre-wrap break-words ${memoOpen ? '' : 'line-clamp-2'}`}>{memo}</span>
                            </button>
                        ) : (
                            <span className="break-words whitespace-pre-wrap">{memo}</span>
                        )
                    ) : (
                        '—'
                    )}
                </Cell>
                <div className="flex items-center justify-end gap-1.5 max-lg:mt-1">
                    {canEdit && (
                        <>
                            <button type="button" aria-label={`${name} 고치기`} onClick={onEdit} className="rounded p-1 text-faint opacity-0 group-hover:opacity-100 hover:bg-white hover:text-ink focus-visible:opacity-100 max-lg:opacity-100">
                                <Pencil aria-hidden className="size-3.5" />
                            </button>
                            <button type="button" aria-label={`${name} 삭제`} onClick={onDelete} className="rounded p-1 text-faint opacity-0 group-hover:opacity-100 hover:bg-white hover:text-rejected-fg focus-visible:opacity-100 max-lg:opacity-100">
                                <Trash2 aria-hidden className="size-3.5" />
                            </button>
                        </>
                    )}
                    {canCopy && (
                        <button type="button" disabled={busy} onClick={copy} title={line.field ? '비밀번호 복사(기록이 남아요)' : '아이디 복사'} className="text-xs font-semibold text-primary hover:underline disabled:opacity-50">
                            복사
                        </button>
                    )}
                </div>
            </div>
            {notice && (
                <p role="status" className="mt-1 text-xs text-primary">
                    {notice}
                </p>
            )}
        </li>
    );
}

// 칸 — 넓은 화면은 표 칸, 휴대폰은 '이름 값' 한 줄
function Cell({ name, children }: { name: string; children: React.ReactNode }) {
    return (
        <div className="flex min-w-0 gap-2 text-ink max-lg:text-[13px]">
            <span className="w-16 shrink-0 text-muted lg:hidden">{name}</span>
            <div className="min-w-0 flex-1 break-all lg:text-[#3f3f46]">{children}</div>
        </div>
    );
}
