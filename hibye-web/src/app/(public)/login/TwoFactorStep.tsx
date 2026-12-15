'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { apiFetch } from '@/lib/api';
import { loginErrorMessage } from '@/lib/authMessages';
import { fillDigits, mmss } from '@/lib/twoFactor';

type VerifyResponse = { loginSuccess: boolean; error?: string; left?: number };
const EMPTY = ['', '', '', '', '', ''];

// 로그인 2단계 인증(피그마 '관리자PC_41') — 본인 Slack DM으로 보낸 6자리 번호(시안은 문자, 발송 업체 계약 전이라 Slack)
// 6자리를 다 넣으면 자동 확인. 3분이 지나면 '번호 다시 받기'만. 5번 틀리면 10분 잠금(서버)
export function TwoFactorStep({ challenge, expiresIn, onDone, onBack }: { challenge: string; expiresIn: number; onDone: () => void; onBack: () => void }) {
    const [digits, setDigits] = useState(EMPTY);
    const [deadline, setDeadline] = useState(() => Date.now() + expiresIn * 1000);
    const [left, setLeft] = useState(expiresIn);
    const [trust, setTrust] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [info, setInfo] = useState('');
    const refs = useRef<(HTMLInputElement | null)[]>([]);
    const expired = left <= 0;

    useEffect(() => {
        const t = setInterval(() => setLeft(Math.round((deadline - Date.now()) / 1000)), 1000);
        return () => clearInterval(t);
    }, [deadline]);
    useEffect(() => refs.current[0]?.focus(), []);

    const submit = async (code: string) => {
        if (busy || code.length !== 6) return;
        setBusy(true);
        setError('');
        setInfo('');
        try {
            const r = await apiFetch<VerifyResponse>('/api/users/login/verify', { method: 'POST', body: { challenge, code, trustDevice: trust } });
            if (r.loginSuccess) return onDone();
            setDigits(EMPTY);
            refs.current[0]?.focus();
            if (r.error === 'Invalid code') setError(`번호가 맞지 않아요. ${r.left ?? 0}번 더 틀리면 10분 동안 로그인할 수 없어요.`);
            else if (r.error === 'Code expired') setError('번호가 만료됐어요. 번호를 다시 받아 주세요.');
            else setError(loginErrorMessage(r.error));
        } catch {
            setError('확인 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.');
        }
        setBusy(false);
    };

    const change = (i: number, value: string) => {
        const next = fillDigits(digits, i, value);
        setDigits(next);
        const nextEmpty = next.findIndex(d => !d);
        if (value) refs.current[nextEmpty === -1 ? 5 : nextEmpty]?.focus();
        if (nextEmpty === -1) void submit(next.join(''));
    };

    const resend = async () => {
        setError('');
        setInfo('');
        try {
            const r = await apiFetch<{ ok: boolean; error?: string; expiresIn?: number }>('/api/users/login/resend', { method: 'POST', body: { challenge } });
            if (r.ok) {
                setDeadline(Date.now() + (r.expiresIn ?? 180) * 1000);
                setLeft(r.expiresIn ?? 180);
                setDigits(EMPTY);
                setInfo('새 번호를 Slack DM으로 보냈어요.');
                refs.current[0]?.focus();
            } else
                setError(
                    r.error === 'Too soon'
                        ? '30초 뒤에 다시 받을 수 있어요.'
                        : r.error === 'Too many resends'
                          ? '번호를 너무 많이 받았어요. 처음부터 다시 로그인해 주세요.'
                          : r.error === 'Code expired'
                            ? '시간이 많이 지났어요. 처음부터 다시 로그인해 주세요.'
                            : loginErrorMessage(r.error),
                );
        } catch {
            setError('번호를 보내지 못했어요. 잠시 후 다시 시도해 주세요.');
        }
    };

    return (
        <div>
            <p className="mt-6 text-[17px] font-semibold text-primary">2단계 인증</p>
            <h1 className="mt-2 text-[26px] font-bold tracking-tight">인증번호를 입력해주세요</h1>
            <p className="mt-2 mb-5 text-sm text-muted">Slack DM으로 보낸 6자리 번호를 3분 안에 입력해주세요.</p>
            <div className="grid grid-cols-6 gap-2" role="group" aria-label="인증번호 6자리">
                {digits.map((d, i) => (
                    <input
                        key={i}
                        ref={el => {
                            refs.current[i] = el;
                        }}
                        value={d}
                        inputMode="numeric"
                        autoComplete={i === 0 ? 'one-time-code' : 'off'}
                        aria-label={`${i + 1}번째 숫자`}
                        disabled={busy || expired}
                        onChange={e => change(i, e.target.value)}
                        onKeyDown={e => e.key === 'Backspace' && !d && i > 0 && refs.current[i - 1]?.focus()}
                        onPaste={e => {
                            e.preventDefault();
                            change(i, e.clipboardData.getData('text'));
                        }}
                        className={`aspect-square w-full rounded-xl border bg-white text-center text-xl font-bold text-ink focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft disabled:bg-surface ${error ? 'border-error' : 'border-line'}`}
                    />
                ))}
            </div>
            <div className="mt-3 flex items-center justify-between text-[13px]">
                <span className={expired ? 'text-muted' : 'font-semibold text-error'}>{expired ? '시간이 지났어요' : `남은 시간 ${mmss(left)}`}</span>
                <button type="button" onClick={resend} className="font-semibold text-primary hover:underline">
                    번호 다시 받기
                </button>
            </div>
            {(error || info) && (
                <p role={error ? 'alert' : 'status'} className={`mt-3 text-[13px] ${error ? 'text-error' : 'text-approved-fg'}`}>
                    {error || info}
                </p>
            )}
            <label className="mt-4 flex items-center gap-2 text-[13px] text-ink">
                <input type="checkbox" checked={trust} onChange={e => setTrust(e.target.checked)} className="size-4 accent-primary" />이 기기에서 30일 동안 묻지 않기
            </label>
            <Button disabled={busy || expired || digits.some(x => !x)} onClick={() => submit(digits.join(''))} className="mt-4 w-full py-3.5 text-[15px]">
                {busy ? '확인 중…' : '확인'}
            </Button>
            <p className="mt-4 rounded-xl bg-surface px-4 py-3 text-xs text-muted">5번 틀리면 10분 동안 로그인할 수 없어요. Slack DM이 오지 않으면 최고 관리자에게 요청해주세요.</p>
            <button type="button" onClick={onBack} className="mt-4 text-[13px] text-muted hover:text-ink">
                ← 다른 계정으로 로그인
            </button>
        </div>
    );
}
