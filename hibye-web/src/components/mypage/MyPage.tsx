'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { Skeleton } from '@/components/ui/Skeleton';
import { TextField } from '@/components/ui/TextField';
import { apiFetch, ApiError } from '@/lib/api';
import { toDays } from '@/lib/leave';
import {
    myProfileErrorMessage,
    passwordErrorMessage,
    toMyProfileForm,
    toMyProfilePayload,
    validateMyProfile,
    validatePasswordForm,
    type MyInfo,
    type MyProfileErrors,
    type MyProfileForm,
    type PasswordErrors,
    type PasswordForm,
} from '@/lib/mypage';
import { EMPLOYMENT_LABEL, GENDER_LABEL } from '@/lib/profile';
import { toast } from '@/components/ui/Feedback';

// 마이페이지 — 내 정보(일부 본인 수정), 연차·휴가, 비밀번호 변경. 데이터는 언제나 로그인한 본인 것(/api/users/me)
export function MyPage() {
    const { state, reload, refresh } = useApiData<{ me: MyInfo }>('/api/users/me', undefined, 'GET');

    return (
        <main className="flex w-full flex-1 flex-col gap-4 px-4 py-6 lg:gap-5 lg:px-10 lg:py-8">
            <div>
                <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">마이페이지</h1>
                <p className="mt-1.5 text-sm text-muted">내 정보를 확인하고 바꿀 수 있어요.</p>
            </div>
            {/* 피그마 '관리자PC_09' — 왼쪽 내 정보 | 오른쪽 회사 정보·비밀번호 */}
            <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
                {state.status === 'loading' && (
                    <>
                        <Skeleton className="h-72" />
                        <Skeleton className="h-40" />
                    </>
                )}
                {state.status === 'error' && (
                    <Card>
                        <ErrorState onRetry={reload} />
                    </Card>
                )}
                {state.status === 'ok' && (
                    <>
                        {/* 저장 후 서버 값으로 폼을 다시 채우도록 key에 값 포함 */}
                        <ProfileCard key={JSON.stringify(state.data.me)} me={state.data.me} onSaved={refresh} />
                        <div className="flex flex-col gap-4 lg:gap-5">
                            <WorkInfoCard me={state.data.me} />
                            <PasswordCard />
                        </div>
                    </>
                )}
            </div>
        </main>
    );
}

function ProfileCard({ me, onSaved }: { me: MyInfo; onSaved: () => void }) {
    const router = useRouter();
    const [form, setForm] = useState<MyProfileForm>(() => toMyProfileForm(me));
    const [errors, setErrors] = useState<MyProfileErrors>({});
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
    const [saving, setSaving] = useState(false);
    const set = (patch: Partial<MyProfileForm>) => setForm(prev => ({ ...prev, ...patch }));

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const found = validateMyProfile(form);
        setErrors(found);
        setMessage(null);
        if (Object.keys(found).length > 0) return;
        setSaving(true);
        try {
            await apiFetch('/api/users/me/profile', { method: 'POST', body: toMyProfilePayload(form) });
            toast('저장했어요');
            setMessage({ ok: true, text: '저장했어요.' });
            onSaved();
            router.refresh(); // 헤더 이름 갱신
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) return router.replace('/login?redirect=/mypage');
            setMessage({ ok: false, text: myProfileErrorMessage(error) });
        } finally {
            setSaving(false);
        }
    }

    return (
        <Card title="내 정보">
            <form onSubmit={save} className="flex flex-col gap-4" noValidate>
                <p className="text-[13px] text-muted">
                    이메일 <span className="ml-1 text-ink">{me.user_email ?? me.user_id}</span> (로그인 아이디라 바꿀 수 없어요)
                </p>
                <TextField label="이름" name="name" value={form.name} maxLength={50} autoComplete="name" error={errors.name} onChange={e => set({ name: e.target.value })} />
                <TextField
                    label="연락처"
                    name="phone"
                    type="tel"
                    value={form.phone}
                    autoComplete="tel"
                    placeholder="010-1234-5678"
                    error={errors.phone}
                    onChange={e => set({ phone: e.target.value })}
                />
                <TextField label="생년월일" name="birth" type="date" value={form.birth} error={errors.birth} onChange={e => set({ birth: e.target.value })} />
                <RadioGroup
                    label="성별"
                    name="gender"
                    value={form.gender}
                    options={Object.entries(GENDER_LABEL).map(([value, label]) => ({ value, label }))}
                    onChange={v => set({ gender: v as MyProfileForm['gender'] })}
                />
                <div className="flex flex-wrap items-center gap-3">
                    <Button type="submit" disabled={saving}>
                        {saving ? '저장 중…' : '저장'}
                    </Button>
                    {message && (
                        <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-approved-fg' : 'text-rejected-fg'}`}>
                            {message.text}
                        </p>
                    )}
                </div>
            </form>
        </Card>
    );
}

// 관리자가 정하는 정보 — 보기만 (입사일·고용형태는 월차 자동 부여에 쓰임)
function WorkInfoCard({ me }: { me: MyInfo }) {
    const rows: [string, string][] = [
        ['입사일', me.user_doe ?? '-'],
        ['부서', me.dept_name ?? '-'],
        ['직급', me.position_name ?? '-'],
        ['고용형태', me.employment_type ? EMPLOYMENT_LABEL[me.employment_type] : '-'],
        ['남은 연차', `${toDays(me.user_stip)}일`],
        ['남은 휴가', `${toDays(me.user_vaca)}일`],
    ];
    return (
        <Card
            title="회사 정보"
            action={
                <Link href="/vaca" className="text-sm font-medium text-primary hover:underline">
                    근태 신청 →
                </Link>
            }
        >
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
                {rows.map(([label, value]) => (
                    <div key={label}>
                        <dt className="text-xs text-muted">{label}</dt>
                        <dd className="mt-1 text-base font-bold text-ink">{value}</dd>
                    </div>
                ))}
            </dl>
            <p className="mt-4 text-xs text-muted">입사일·부서·직급·고용형태를 바꾸려면 관리자에게 요청해 주세요.</p>
        </Card>
    );
}

const EMPTY_PASSWORD: PasswordForm = { current: '', next: '', confirm: '' };

function PasswordCard() {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [form, setForm] = useState<PasswordForm>(EMPTY_PASSWORD);
    const [errors, setErrors] = useState<PasswordErrors>({});
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
    const [saving, setSaving] = useState(false);
    const set = (patch: Partial<PasswordForm>) => setForm(prev => ({ ...prev, ...patch }));

    async function change(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const found = validatePasswordForm(form);
        setErrors(found);
        setMessage(null);
        if (Object.keys(found).length > 0) return;
        setSaving(true);
        try {
            await apiFetch('/api/users/me/password', { method: 'POST', body: { current: form.current, next: form.next } });
            setForm(EMPTY_PASSWORD);
            setOpen(false);
            setMessage({ ok: true, text: '비밀번호를 바꿨어요. 다른 기기에서는 로그아웃돼요.' });
        } catch (error) {
            if (error instanceof ApiError && error.status === 401) return router.replace('/login?redirect=/mypage');
            setMessage({ ok: false, text: passwordErrorMessage(error) });
        } finally {
            setSaving(false);
        }
    }

    // 시안 '비밀번호 · 보안' — 비밀번호 변경(줄을 누르면 칸이 열림), 2단계 인증·Slack 알림·로그인 기록
    return (
        <Card title="비밀번호 · 보안">
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(v => !v)}
                className="flex w-full items-center justify-between rounded-lg py-2 text-left text-sm hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
            >
                비밀번호 변경
                <ChevronRight aria-hidden className={`size-4 text-muted transition-transform ${open ? 'rotate-90' : ''}`} />
            </button>
            {message?.ok && !open && (
                <p role="status" className="mt-2 text-sm text-approved-fg">
                    {message.text}
                </p>
            )}
            {open && (
                <form onSubmit={change} className="mt-3 flex flex-col gap-4" noValidate>
                    <TextField
                        label="현재 비밀번호"
                        name="current"
                        type="password"
                        autoComplete="current-password"
                        value={form.current}
                        error={errors.current}
                        onChange={e => set({ current: e.target.value })}
                    />
                    <div className="grid gap-4 sm:grid-cols-2">
                        <TextField
                            label="새 비밀번호"
                            name="next"
                            type="password"
                            autoComplete="new-password"
                            value={form.next}
                            error={errors.next}
                            hint="영문과 숫자 또는 특수문자를 섞어 8~15자"
                            onChange={e => set({ next: e.target.value })}
                        />
                        <TextField
                            label="새 비밀번호 확인"
                            name="confirm"
                            type="password"
                            autoComplete="new-password"
                            value={form.confirm}
                            error={errors.confirm}
                            onChange={e => set({ confirm: e.target.value })}
                        />
                    </div>
                    <div className="flex items-center justify-end gap-3">
                        {message && (
                            <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-approved-fg' : 'text-rejected-fg'}`}>
                                {message.text}
                            </p>
                        )}
                        <Button type="submit" disabled={saving}>
                            {saving ? '바꾸는 중…' : '비밀번호 변경'}
                        </Button>
                    </div>
                </form>
            )}
            <SecurityRows />
        </Card>
    );
}

type Security = { twoFactor: boolean; twoFactorRequired: boolean; devices: { name: string; firstSeen: string; lastSeen: string; trusted: boolean; current: boolean }[] };
const SEEN = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

// 2단계 인증 상태(바꾸기는 최고 관리자 — 계정·권한), Slack 알림, 최근 로그인 기기 5개(누르면 펼침)
function SecurityRows() {
    const { state } = useApiData<Security>('/api/users/me/security', undefined, 'GET');
    const [open, setOpen] = useState(false);
    if (state.status !== 'ok') return null;
    const { twoFactor, twoFactorRequired, devices } = state.data;
    const row = 'flex w-full items-center justify-between border-t border-line py-2.5 text-left text-sm';
    return (
        <div className="mt-1">
            <p className={row}>
                2단계 인증 (Slack DM)
                <span className={twoFactor ? 'font-semibold text-approved-fg' : 'text-muted'} title={twoFactorRequired ? '최고 관리자는 늘 켜져 있어요' : '켜고 끄기는 최고 관리자에게 요청해 주세요'}>
                    {twoFactor ? '켜짐' : '꺼짐'}
                </span>
            </p>
            <p className={row}>
                Slack 알림 받기
                <span className="text-muted">#출퇴근 채널 · 개인 DM</span>
            </p>
            <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)} className={`${row} hover:text-primary focus-visible:outline-2 focus-visible:outline-primary`}>
                로그인 기록
                <span className="flex items-center gap-1 text-muted">
                    최근 {devices.length}개 기기
                    <ChevronRight aria-hidden className={`size-4 transition-transform ${open ? 'rotate-90' : ''}`} />
                </span>
            </button>
            {open && (
                <ul className="flex flex-col gap-1.5 pb-1">
                    {devices.map((d, i) => (
                        <li key={i} className="flex flex-wrap items-center gap-x-2 rounded-lg bg-surface px-3 py-2 text-[13px]">
                            <span className="font-semibold">{d.name}</span>
                            {d.current && <span className="text-xs text-primary">지금 기기</span>}
                            {d.trusted && <span className="text-xs text-muted">· 믿는 기기</span>}
                            <span className="ml-auto text-xs tabular-nums text-muted">마지막 {SEEN.format(new Date(d.lastSeen))}</span>
                        </li>
                    ))}
                    <li className="px-1 text-xs text-faint">모르는 기기가 있으면 비밀번호를 바꿔 주세요. 다른 기기는 바로 로그아웃돼요.</li>
                </ul>
            )}
        </div>
    );
}
