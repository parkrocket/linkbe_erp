'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Modal } from '@/components/leave/Modal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { FIELD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { useCanEdit } from '@/components/ui/CanEdit';
import { toast } from '@/components/ui/Feedback';
import { STAGE_LABEL, STAGE_TONE, type ApplicantDetail } from '@/lib/recruit';

// 지원자 상세(오른쪽 패널) — 연락처·경력·자기소개·포트폴리오·서류 내려받기·메모·삭제. 지원자가 쓴 글은 글자 그대로
export function ApplicantPanel({ id, onClose, onChanged, onDeleted }: { id: number; onClose: () => void; onChanged: () => void; onDeleted: () => void }) {
    const { state, reload } = useApiData<{ applicant: ApplicantDetail }>(`/api/admin/recruit/applicants/${id}`, undefined, 'GET');
    const a = state.status === 'ok' ? state.data.applicant : null;
    return (
        <Modal open side title="지원자" onClose={onClose}>
            {state.status === 'loading' && <Skeleton className="h-64 w-full" />}
            {state.status === 'error' && <ErrorState onRetry={reload} />}
            {a && <Detail key={a.id} a={a} onChanged={onChanged} onDeleted={onDeleted} />}
        </Modal>
    );
}

function Detail({ a, onChanged, onDeleted }: { a: ApplicantDetail; onChanged: () => void; onDeleted: () => void }) {
    const canEdit = useCanEdit(); // 보기 권한만이면 추가·저장·삭제 숨김
    const [memo, setMemo] = useState(a.adminMemo);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
    // 포트폴리오 주소는 서버가 http(s)만 저장하지만 화면에서도 한 번 더 확인
    const safeUrl = /^https?:\/\//i.test(a.portfolioUrl) ? a.portfolioUrl : '';

    const saveMemo = async () => {
        setBusy(true);
        setNotice(null);
        try {
            await apiFetch(`/api/admin/recruit/applicants/${a.id}/memo`, { method: 'POST', body: { memo } });
            toast('저장했어요');
            setNotice({ ok: true, text: '메모를 저장했어요.' });
            onChanged();
        } catch {
            setNotice({ ok: false, text: '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.' });
        }
        setBusy(false);
    };
    const remove = async () => {
        if (window.prompt(`${a.name}님의 지원서와 서류를 완전히 삭제할까요? 되돌릴 수 없어요.\n\n계속하려면 "삭제"를 입력해 주세요.`, '')?.trim() !== '삭제') return;
        setBusy(true);
        try {
            await apiFetch(`/api/admin/recruit/applicants/${a.id}`, { method: 'DELETE' });
            onDeleted();
        } catch {
            setNotice({ ok: false, text: '삭제하지 못했어요.' });
            setBusy(false);
        }
    };

    const rows: [string, string][] = [
        ['이메일', a.email],
        ['연락처', a.phone],
        ['경력', a.careerNote || '-'],
        ...(a.interest ? ([['관심 분야', a.interest]] as [string, string][]) : []),
        ['인재풀 동의', a.poolAgree ? '동의(1년 보관)' : '안 함'],
        ['지원', new Date(a.createdAt).toLocaleString('ko-KR')],
    ];
    return (
        <div className="flex flex-col gap-4 text-sm">
            <div>
                <Badge tone={STAGE_TONE[a.stage]}>{STAGE_LABEL[a.stage]}</Badge>
                <p className="mt-2 text-xl font-bold break-words">{a.name}</p>
            </div>
            <dl className="grid grid-cols-[4.5rem_1fr] gap-x-3 gap-y-2.5 rounded-2xl bg-surface p-4">
                {rows.map(([k, v]) => (
                    <div key={k} className="contents">
                        <dt className="text-muted">{k}</dt>
                        <dd className="font-semibold break-words">{v}</dd>
                    </div>
                ))}
            </dl>
            <div>
                <p className="mb-1.5 text-muted">제출 서류</p>
                {a.files.length ? (
                    <ul className="flex flex-col gap-1.5">
                        {a.files.map(f => (
                            <li key={f.id}>
                                <a href={`/node/api/admin/recruit/applicants/${a.id}/files/${f.id}`} className="inline-flex items-center gap-1.5 text-primary underline-offset-2 hover:underline">
                                    <Download aria-hidden className="size-4" />
                                    {f.name} <span className="text-xs text-muted">({Math.ceil(f.size / 1024)}KB)</span>
                                </a>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="text-faint">없음</p>
                )}
            </div>
            {safeUrl && (
                <div>
                    <p className="mb-1.5 text-muted">포트폴리오</p>
                    <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="break-all text-primary hover:underline">
                        {safeUrl}
                    </a>
                </div>
            )}
            {a.intro && (
                <div>
                    <p className="mb-1.5 text-muted">자기소개</p>
                    <p className="whitespace-pre-wrap break-words">{a.intro}</p>
                </div>
            )}
            <label className="flex flex-col gap-1.5 font-medium">
                메모 (지원자에게 보이지 않음)
                <textarea rows={3} maxLength={5000} value={memo} onChange={e => setMemo(e.target.value)} className={`${FIELD} font-normal`} />
            </label>
            {notice && <p className={`text-sm ${notice.ok ? 'text-approved-fg' : 'text-rejected-fg'}`}>{notice.text}</p>}
            <div className="grid grid-cols-2 gap-2">
                {canEdit && (
                <Button variant="secondary" className="text-rejected-fg" disabled={busy} onClick={remove}>
                    지원서 삭제
                </Button>
                )}
                {canEdit && (
                <Button disabled={busy} onClick={saveMemo}>
                    메모 저장
                </Button>
                )}
            </div>
        </div>
    );
}
