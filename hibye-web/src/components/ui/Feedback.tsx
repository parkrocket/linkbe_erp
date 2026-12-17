'use client';

import { Check } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Modal } from '@/components/leave/Modal';
import { Button, buttonClass } from './Button';

// 화면 공통 피드백(피그마 '관리자PC_49_로그인_만료'·'55_삭제_확인'·'56_저장_완료_알림') — AppShell에 한 번 붙이고 어디서나 함수로 부름
// 서로 다른 화면 코드끼리 상태를 나누지 않도록 브라우저 이벤트로 전달

// tone 'primary': 지우는 게 아닌 확인(보내기·다시 진단 등) — 확인 버튼을 빨강 대신 대표색으로
type ConfirmOpts = { title: string; item?: string; sub?: string; note?: string; okLabel?: string; tone?: 'danger' | 'primary' };
type ConfirmReq = ConfirmOpts & { resolve: (ok: boolean) => void };

// 저장 완료 등 짧은 알림(화면 아래 가운데, 2.5초)
export const toast = (text: string) => typeof window !== 'undefined' && window.dispatchEvent(new CustomEvent('hibye:toast', { detail: text }));

// 삭제 확인 — 무엇을 지우는지 보여 주고 true/false. FeedbackHost가 없는 화면(로그인 전)에서는 브라우저 확인창
export const confirmDelete = (opts: ConfirmOpts): Promise<boolean> => {
    if (typeof window === 'undefined') return Promise.resolve(false);
    if (!document.querySelector('[data-feedback-host]')) return Promise.resolve(window.confirm(opts.title));
    return new Promise(resolve => window.dispatchEvent(new CustomEvent('hibye:confirm', { detail: { ...opts, resolve } })));
};

// 로그인 만료 — lib/api가 401을 받으면 부름
export const sessionExpired = () => typeof window !== 'undefined' && window.dispatchEvent(new CustomEvent('hibye:expired'));

export function FeedbackHost() {
    const [toastText, setToastText] = useState<string | null>(null);
    const [confirm, setConfirm] = useState<ConfirmReq | null>(null);
    const [expired, setExpired] = useState<string | null>(null); // 만료 때의 주소(다시 로그인 후 돌아올 곳)
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        const onToast = (e: Event) => {
            setToastText((e as CustomEvent<string>).detail);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => setToastText(null), 2500);
        };
        const onConfirm = (e: Event) => setConfirm((e as CustomEvent<ConfirmReq>).detail);
        // usePathname 대신 그 순간 주소 — 동적 주소 화면에서 Suspense 밖 URL 읽기 경고가 나지 않게
        const onExpired = () => setExpired(window.location.pathname + window.location.search);
        window.addEventListener('hibye:toast', onToast);
        window.addEventListener('hibye:confirm', onConfirm);
        window.addEventListener('hibye:expired', onExpired);
        return () => {
            window.removeEventListener('hibye:toast', onToast);
            window.removeEventListener('hibye:confirm', onConfirm);
            window.removeEventListener('hibye:expired', onExpired);
        };
    }, []);

    const answer = (ok: boolean) => {
        confirm?.resolve(ok);
        setConfirm(null);
    };

    return (
        <div data-feedback-host>
            {toastText && (
                <div role="status" className="fixed bottom-20 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-semibold text-white shadow-lg lg:bottom-8">
                    <Check aria-hidden className="size-4 text-approved-bg" />
                    {toastText}
                </div>
            )}
            {confirm && (
                <Modal open size="sm" title={confirm.title} onClose={() => answer(false)}>
                    {confirm.item && (
                        <div className="rounded-xl bg-surface px-4 py-3">
                            <p className="text-sm font-bold break-words">{confirm.item}</p>
                            {confirm.sub && <p className="mt-0.5 text-xs text-muted">{confirm.sub}</p>}
                        </div>
                    )}
                    <p className="mt-3 text-[13px] text-muted">{confirm.note ?? '지우면 되돌릴 수 없어요.'}</p>
                    <div className="mt-5 grid grid-cols-2 gap-2">
                        <Button variant="secondary" onClick={() => answer(false)}>
                            취소
                        </Button>
                        <Button className={confirm.tone === 'primary' ? '' : 'bg-error! hover:bg-error/85!'} onClick={() => answer(true)} autoFocus>
                            {confirm.okLabel ?? '삭제'}
                        </Button>
                    </div>
                </Modal>
            )}
            {expired && (
                <Modal open size="sm" title="로그인이 만료되었어요" onClose={() => setExpired(null)}>
                    <p className="text-sm text-muted">로그인 시간이 지나 보안을 위해 로그아웃됐어요. 다시 로그인하면 보던 화면으로 돌아와요.</p>
                    <a href={`/login?redirect=${encodeURIComponent(expired)}`} className={buttonClass('primary', 'mt-5 flex w-full py-3')}>
                        다시 로그인
                    </a>
                    <p className="mt-3 text-center text-xs text-faint">공용 PC라면 로그인 후 &quot;로그인 유지&quot;를 꺼주세요.</p>
                </Modal>
            )}
        </div>
    );
}
