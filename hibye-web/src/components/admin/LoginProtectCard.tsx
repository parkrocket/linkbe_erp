'use client';

import { useState } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { FIELD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { useCanEdit } from '@/components/ui/CanEdit';
import { toast } from '@/components/ui/Feedback';
import { saveLoginProtect, type LoginProtect } from './adminApi';

// 사이트 설정 › 보안 오른쪽 '로그인 보호'(피그마 '관리자PC_35-1') — 실패 자동 차단·새 기기 알림. 해외 IP 막기는 사용자 결정으로 뺌
export function LoginProtectCard() {
    const { state, reload } = useApiData<LoginProtect>('/api/admin/login-protect', undefined, 'GET');
    return (
        <section className="flex flex-col gap-4 rounded-(--radius-card) bg-white p-5 lg:p-6">
            <div>
                <h2 className="text-[17px] font-bold">로그인 보호</h2>
                <p className="mt-2 text-[13px] text-muted">hibye 직원 로그인에 적용돼요. 자동 차단된 IP는 왼쪽 목록에 함께 보이고 바로 해제할 수 있어요.</p>
            </div>
            {state.status === 'loading' && <Skeleton className="h-40 w-full" />}
            {state.status === 'error' && <ErrorState onRetry={reload} />}
            {state.status === 'ok' && <Form key={JSON.stringify(state.data)} initial={state.data} />}
        </section>
    );
}

function Form({ initial }: { initial: LoginProtect }) {
    const [v, setV] = useState(initial);
    const [busy, setBusy] = useState(false);
    const canEdit = useCanEdit(); // 보기 권한만이면 저장 버튼 비활성
    const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const set = <K extends keyof LoginProtect>(k: K, val: LoginProtect[K]) => setV(prev => ({ ...prev, [k]: val }));
    const num = (k: 'maxFails' | 'windowMin' | 'blockMin', min: number, max: number, unit: string, label: string) => (
        <label className="flex items-center gap-2 text-[13px]">
            <span className="w-24 shrink-0 text-muted">{label}</span>
            <input
                type="number"
                min={min}
                max={max}
                disabled={!v.autoBlock}
                className={`${FIELD} w-24 py-1.5 text-right disabled:bg-surface`}
                value={v[k]}
                onChange={e => set(k, Number(e.target.value))}
            />
            <span className="text-faint">
                {unit} ({min}~{max})
            </span>
        </label>
    );
    const save = async () => {
        setBusy(true);
        setMsg(null);
        try {
            await saveLoginProtect(v);
            toast('저장했어요');
            setMsg({ ok: true, text: '저장했어요.' });
        } catch {
            setMsg({ ok: false, text: '저장하지 못했어요. 숫자 범위를 확인해 주세요.' });
        }
        setBusy(false);
    };
    return (
        <>
            <div className="border-t border-line pt-4">
                <Switch checked={v.autoBlock} onChange={val => set('autoBlock', val)} label="로그인 실패 시 자동 차단" hint={`${v.windowMin}분 안에 ${v.maxFails}회 실패하면 그 IP를 ${v.blockMin}분 동안 막아요`} />
                <div className="mt-3 flex flex-col gap-2 pl-1">
                    {num('maxFails', 3, 20, '회', '실패 횟수')}
                    {num('windowMin', 5, 60, '분 안에', '세는 시간')}
                    {num('blockMin', 5, 1440, '분 차단', '차단 시간')}
                </div>
                <p className="mt-2 text-[11px] text-faint">같은 계정은 IP와 상관없이 10회 실패하면 잠시 로그인을 막아요. 사무실 IP는 차단하지 않아요.</p>
            </div>
            <div className="border-t border-line pt-4">
                <Switch checked={v.newDeviceAlert} onChange={val => set('newDeviceAlert', val)} label="새 기기 로그인 알림" hint="처음 보는 브라우저에서 로그인하면 본인에게 Slack DM과 hibye 알림을 보내요" />
            </div>
            {msg && <p className={`text-sm ${msg.ok ? 'text-approved-fg' : 'text-rejected-fg'}`}>{msg.text}</p>}
            <Button disabled={busy || !canEdit} className="self-start" onClick={save}>
                {busy ? '저장 중…' : '저장'}
            </Button>
        </>
    );
}

function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
    return (
        <label className="flex cursor-pointer items-center justify-between gap-3">
            <span>
                <span className="block text-sm font-semibold">{label}</span>
                <span className="mt-0.5 block text-xs text-muted">{hint}</span>
            </span>
            <input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} className="peer sr-only" />
            <span
                aria-hidden
                className="relative h-5 w-9 shrink-0 rounded-full bg-line-strong transition-colors peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4"
            />
        </label>
    );
}
