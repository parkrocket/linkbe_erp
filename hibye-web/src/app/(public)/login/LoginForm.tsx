'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { apiFetch, ApiError } from '@/lib/api';
import { loginErrorMessage } from '@/lib/authMessages';
import { safeRedirect } from '@/lib/redirect';
import { TwoFactorStep } from './TwoFactorStep';

// twoFactor: 2단계 인증 대상 — 쿠키 대신 챌린지, 번호는 본인 Slack DM
type LoginResponse = { loginSuccess: boolean; error?: string; twoFactor?: boolean; challenge?: string; expiresIn?: number };

const INPUT_CLASS =
    'w-full rounded-xl border bg-white px-3.5 py-3 text-sm text-ink placeholder:text-faint focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft';

export function LoginForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [step, setStep] = useState<{ challenge: string; expiresIn: number } | null>(null);
    const done = () => {
        router.replace(safeRedirect(searchParams.get('redirect')));
        router.refresh();
    };

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setSubmitting(true);
        setError('');

        try {
            // 로그인 쿠키(x_auth)는 API 응답(Set-Cookie)이 설정 — 화면 코드는 토큰을 다루지 않음
            const res = await apiFetch<LoginResponse>('/api/users/login', {
                method: 'POST',
                // remember: 체크하면 30일, 아니면 24시간 (서버가 쿠키·토큰 만료를 정함)
                body: { email: form.get('email'), password: form.get('password'), remember: form.get('remember') === 'on' },
            });
            if (res.twoFactor && res.challenge) {
                setStep({ challenge: res.challenge, expiresIn: res.expiresIn ?? 180 });
                return;
            }
            if (!res.loginSuccess) {
                // 승인 대기·거절·비활성은 사유 안내, 그 외는 계정 존재 여부를 드러내지 않는 단일 문구
                setError(loginErrorMessage(res.error));
                return;
            }
            done();
        } catch (e) {
            // 차단된 IP(403 Blocked ip — 로그인 실패 반복 자동 차단 포함)는 따로 안내
            setError(e instanceof ApiError && e.reason === 'Blocked ip' ? loginErrorMessage('Blocked ip') : '로그인 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.');
        } finally {
            setSubmitting(false);
        }
    }

    if (step) return <TwoFactorStep challenge={step.challenge} expiresIn={step.expiresIn} onDone={done} onBack={() => setStep(null)} />;

    return (
        <>
            <h1 className="mt-6 text-[26px] font-bold tracking-tight">로그인</h1>
            <p className="mt-2 mb-6 text-sm text-muted">링크비 구성원 계정으로 들어와요.</p>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <label className="flex flex-col gap-2 text-[13px] font-semibold text-ink">
                    이메일
                    <input name="email" type="email" required autoComplete="email" className={`${INPUT_CLASS} border-line`} />
                </label>
                <label className="flex flex-col gap-2 text-[13px] font-semibold text-ink">
                    비밀번호
                    <input
                        name="password"
                        type="password"
                        required
                        autoComplete="current-password"
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? 'login-error' : undefined}
                        className={`${INPUT_CLASS} ${error ? 'border-error' : 'border-line'}`}
                    />
                </label>
                {error && (
                    <p id="login-error" role="alert" className="-mt-2 text-[13px] text-error">
                        {error}
                    </p>
                )}
                {/* 기본은 꺼짐 — 공용 PC에서 30일 로그인이 남지 않게 */}
                <label className="flex items-center gap-2 text-[13px] text-ink">
                    <input name="remember" type="checkbox" className="size-4 accent-primary" aria-describedby="remember-hint" />
                    로그인 유지 (이 기기)
                    <span id="remember-hint" className="text-xs text-faint">
                        30일 · 공용 PC에서는 끄세요
                    </span>
                </label>
                <Button type="submit" disabled={submitting} className="mt-1 w-full py-3.5 text-[15px]">
                    {submitting ? '로그인 중…' : '로그인'}
                </Button>
            </form>
            <p className="mt-5 text-center text-sm text-muted">
                처음 오셨나요?{' '}
                <Link href="/register" className="font-semibold text-primary hover:underline">
                    회원가입
                </Link>
            </p>
            <p className="mt-5 rounded-xl bg-surface px-4 py-3 text-xs text-muted">승인된 계정만 들어올 수 있고, 계정이 비활성화되면 그 즉시 막혀요.</p>
        </>
    );
}
