'use client';

import { useState, type ReactNode } from 'react';
import { useApiData } from '@/components/dashboard/useApiData';
import { Button } from '@/components/ui/Button';
import { useCanEdit } from '@/components/ui/CanEdit';
import { ErrorState } from '@/components/ui/ErrorState';
import { toast } from '@/components/ui/Feedback';
import { FIELD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, ApiError } from '@/lib/api';

// 사이트 설정 › 무료 점검 · 리포트(피그마 '관리자PC_34-2') — 서버 utils/reportSettings.js와 같은 칸
// 시안의 'AI 질문 수'·'경쟁사 비교'는 AI 기능이 생길 때(사용자 검토 뒤) 추가
type ShowKey = 'name' | 'title' | 'email' | 'tel' | 'mobile';
type Settings = {
    contactMode: 'company' | 'assignee';
    show: Record<ShowKey, boolean>;
    email: string;
    tel: string;
    senderName: string;
    requestOn: boolean;
    deadlineDays: number;
    checkPerDay: number;
    checkCacheHours: number;
};
type Company = { name: string; email: string; tel: string };
const SHOW: { key: ShowKey; label: string }[] = [
    { key: 'name', label: '이름' },
    { key: 'title', label: '직함' },
    { key: 'email', label: '이메일' },
    { key: 'tel', label: '업무 전화' },
    { key: 'mobile', label: '휴대폰' },
];
const ERROR: Record<string, string> = {
    'Invalid email': '대표 이메일 형식을 확인해 주세요.',
    'Invalid tel': '대표 전화는 숫자와 - 만 적어 주세요.',
    'Invalid senderName': '메일 보내는 사람 이름을 40자 안으로 적어 주세요.',
    'Invalid deadlineDays': '발송 기한은 1~30 영업일로 정해 주세요.',
    'Invalid checkPerDay': '하루 점검 횟수는 1~1000회로 정해 주세요.',
    'Invalid checkCacheHours': '결과 재사용은 0~168시간으로 정해 주세요.',
};
const LABEL = 'w-36 shrink-0 text-sm font-semibold';
const HINT = 'text-xs text-muted';

export function ReportSettingsPage() {
    const { state, reload } = useApiData<{ settings: Settings; company: Company }>('/api/admin/report-settings', undefined, 'GET');
    if (state.status === 'loading') return <Skeleton className="h-96 w-full" />;
    if (state.status === 'error') return <ErrorState onRetry={reload} />;
    return <Form initial={state.data.settings} company={state.data.company} />;
}

function Form({ initial, company }: { initial: Settings; company: Company }) {
    const canEdit = useCanEdit();
    const [s, setS] = useState<Settings>(initial);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
    const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS(prev => ({ ...prev, [k]: v }));
    const num = (k: 'deadlineDays' | 'checkPerDay' | 'checkCacheHours') => (v: string) => set(k, v === '' ? 0 : Math.trunc(Number(v)) || 0);

    const save = async () => {
        setBusy(true);
        setMessage(null);
        try {
            await apiFetch('/api/admin/report-settings', { method: 'POST', body: s });
            toast('저장했어요');
            setMessage({ ok: true, text: '저장했어요. 리포트·메일·linkbe.kr 무료 점검에 1분 안에 반영돼요.' });
        } catch (e) {
            setMessage({ ok: false, text: ERROR[e instanceof ApiError ? (e.reason ?? '') : ''] ?? '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.' });
        }
        setBusy(false);
    };

    // 미리보기 — 대표 연락처 기준(담당자 표시는 리포트마다 담당자 값으로 바뀜)
    const email = s.email || company.email;
    const tel = s.tel || company.tel;
    const assignee = s.contactMode === 'assignee';
    const sample = assignee
        ? {
              label: [s.show.name && '홍길동', s.show.title && '팀장'].filter(Boolean).join(' ') || company.name,
              lines: [s.show.email && 'hong@linkbe.kr', s.show.tel && tel, s.show.mobile && '010-0000-0000'].filter(Boolean) as string[],
          }
        : { label: company.name, lines: [email, tel].filter(Boolean) };

    return (
        <div className="flex flex-col gap-4 lg:gap-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">사이트 설정</h1>
                    <p className="mt-1.5 text-sm text-muted">무료 점검 횟수, 개선안 리포트 발송 기한, 리포트와 메일에 들어가는 연락처를 정해요.</p>
                </div>
                <Button disabled={busy || !canEdit} className="bg-ink! hover:bg-ink/85!" onClick={save}>
                    변경 사항 저장
                </Button>
            </div>
            {message && (
                <p role={message.ok ? 'status' : 'alert'} className={`rounded-lg px-3 py-2.5 text-sm ${message.ok ? 'bg-approved-bg text-approved-fg' : 'bg-rejected-bg text-rejected-fg'}`}>
                    {message.text}
                </p>
            )}

            <div className="grid items-start gap-4 lg:gap-5 xl:grid-cols-[minmax(0,1fr)_28rem]">
                <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
                    <Card title="리포트 · 메일에 표시할 연락처" sub="개선안 리포트 PDF 부록, 웹 리포트, 리포트 발송 메일에 들어가는 연락처예요.">
                        <fieldset className="flex flex-col gap-3" disabled={!canEdit}>
                            <legend className="sr-only">표시 방식</legend>
                            <Radio checked={!assignee} onChange={() => set('contactMode', 'company')} title="대표 연락처 표시 (기본)" desc="회사 대표 이메일 · 전화가 들어가요. 담당자가 바뀌어도 그대로예요." />
                            <Radio checked={assignee} onChange={() => set('contactMode', 'assignee')} title="담당자 연락처 표시" desc="리포트를 맡은 직원의 이름 · 이메일 · 업무 전화가 들어가요. 직원 정보 수정에서 바꾼 값이 바로 반영돼요." />
                        </fieldset>
                        <Row label="표시할 항목" muted={!assignee}>
                            <div className="flex flex-wrap gap-x-5 gap-y-2">
                                {SHOW.map(o => (
                                    <label key={o.key} className={`flex items-center gap-1.5 text-sm ${assignee ? '' : 'text-faint'}`}>
                                        <input type="checkbox" className="size-4 accent-primary" disabled={!assignee || !canEdit} checked={s.show[o.key]} onChange={e => set('show', { ...s.show, [o.key]: e.target.checked })} />
                                        {o.label}
                                    </label>
                                ))}
                            </div>
                        </Row>
                        <Row label="대표 이메일" hint="기본으로 리포트 · 메일에 들어가는 연락처예요.">
                            <input className={`${FIELD} w-full max-w-sm`} type="email" readOnly={!canEdit} placeholder={company.email} value={s.email} maxLength={100} onChange={e => set('email', e.target.value)} />
                        </Row>
                        <Row label="대표 전화" hint="비우면 회사 정보의 전화예요. 담당자 표시의 '업무 전화'도 이 번호예요.">
                            <input className={`${FIELD} w-full max-w-sm`} type="tel" readOnly={!canEdit} placeholder={company.tel} value={s.tel} maxLength={20} onChange={e => set('tel', e.target.value)} />
                        </Row>
                        <Row label="메일 보내는 사람" hint="메일 받는 사람에게 보이는 이름이에요.">
                            <input className={`${FIELD} w-full max-w-sm`} readOnly={!canEdit} value={s.senderName} maxLength={40} onChange={e => set('senderName', e.target.value)} />
                        </Row>
                        <Row label="답장 받을 주소">
                            <p className={`${FIELD} w-full max-w-sm bg-surface text-muted`}>대표 이메일 (담당자 연락처 표시를 고르면 담당자 이메일)</p>
                        </Row>
                    </Card>

                    <Card title="개선안 리포트 (무료)">
                        <Row label="신청 받기">
                            <label className="flex items-center gap-3 text-xs text-muted">
                                <input type="checkbox" role="switch" disabled={!canEdit} checked={s.requestOn} onChange={e => set('requestOn', e.target.checked)} className="peer sr-only" />
                                <span
                                    aria-hidden
                                    className="relative h-6 w-11 shrink-0 rounded-full bg-line-strong transition-colors peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
                                />
                                {s.requestOn ? '켜짐' : '꺼짐'} · 끄면 결과 화면의 [개선안 리포트 받기] 버튼이 숨겨져요
                            </label>
                        </Row>
                        <Row label="발송 기한" hint="신청한 날부터 세요. 마감 하루 전 담당자에게 Slack 알림이 가요.">
                            <Unit unit="영업일" value={s.deadlineDays} onChange={num('deadlineDays')} disabled={!canEdit} />
                        </Row>
                    </Card>

                    <Card title="무료 점검">
                        <Row label="하루 점검 횟수" hint="같은 IP에서 하루(24시간)에 점검할 수 있는 횟수예요.">
                            <Unit unit="회 · IP당" value={s.checkPerDay} onChange={num('checkPerDay')} disabled={!canEdit} />
                        </Row>
                        <Row label="같은 URL 결과 재사용" hint="0이면 매번 새로 점검해요. 사이트를 고친 뒤 바로 다시 점검하면 이 시간 동안은 예전 결과가 보여요.">
                            <Unit unit="시간" value={s.checkCacheHours} onChange={num('checkCacheHours')} disabled={!canEdit} />
                        </Row>
                    </Card>
                </div>

                {/* 오른쪽 미리보기 */}
                <div className="flex flex-col gap-4 lg:gap-5">
                    <Card title="PDF 부록 미리보기" sub="지금 설정으로 리포트 마지막 쪽에 이렇게 들어가요.">
                        <div className="flex items-center justify-between gap-4 rounded-2xl bg-linear-135 from-[#15123a] via-[#2a2180] to-[#5b4cf5] px-5 py-4 text-white">
                            <div className="min-w-0">
                                <p className="text-sm font-bold">고치는 것까지 맡기고 싶다면</p>
                                <p className="mt-0.5 text-[11px] text-white/70">홈페이지 개선 · 유지보수 상담 안내</p>
                            </div>
                            <div className="text-right text-[11px] text-white/75">
                                <p className="font-bold text-white">문의 · {sample.label}</p>
                                <p>{sample.lines.join(' · ')}</p>
                            </div>
                        </div>
                        <span className="self-start rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary">{assignee ? '담당자 연락처 표시 중 (예시 직원)' : '대표 연락처 표시 중 (기본)'}</span>
                    </Card>
                    <Card title="메일 미리보기">
                        <dl className="flex flex-col gap-3 text-sm">
                            <Preview label="보내는 사람">
                                {s.senderName} &lt;{company.email}&gt;
                            </Preview>
                            <Preview label="답장 받을 주소">
                                {assignee ? '담당자 <담당자 이메일>' : `${company.name} <${email}>`}
                            </Preview>
                            <Preview label="서명">
                                {s.senderName} · {sample.lines.join(' · ')}
                            </Preview>
                        </dl>
                        <p className="text-xs text-faint">보내는 주소는 서버 메일 계정이에요. 담당자가 없는 리포트는 대표 연락처로 나가요.</p>
                    </Card>
                </div>
            </div>
        </div>
    );
}

function Card({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
    return (
        <section className="flex min-w-0 flex-col gap-4 rounded-(--radius-card) bg-white p-5 lg:p-6">
            <div>
                <h2 className="text-[17px] font-bold">{title}</h2>
                {sub && <p className="mt-1 text-[13px] text-muted">{sub}</p>}
            </div>
            {children}
        </section>
    );
}

function Row({ label, hint, muted, children }: { label: string; hint?: string; muted?: boolean; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <span className={`${LABEL} ${muted ? 'text-faint' : ''}`}>{label}</span>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:flex-row lg:items-center lg:gap-4">
                {children}
                {hint && <span className={HINT}>{hint}</span>}
            </div>
        </div>
    );
}

function Radio({ checked, onChange, title, desc }: { checked: boolean; onChange: () => void; title: string; desc: string }) {
    return (
        <label className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${checked ? 'border-primary bg-primary-soft' : 'border-line bg-white'}`}>
            <input type="radio" name="contactMode" className="mt-0.5 size-4 accent-primary" checked={checked} onChange={onChange} />
            <span>
                <span className="block text-sm font-semibold">{title}</span>
                <span className="mt-1 block text-[13px] text-muted">{desc}</span>
            </span>
        </label>
    );
}

function Unit({ unit, value, onChange, disabled }: { unit: string; value: number; onChange: (v: string) => void; disabled: boolean }) {
    return (
        <span className={`${FIELD} flex w-40 shrink-0 items-center gap-2`}>
            <input type="number" inputMode="numeric" min={0} className="w-full min-w-0 bg-transparent outline-none" disabled={disabled} value={value} onChange={e => onChange(e.target.value)} />
            <span className="shrink-0 text-[13px] whitespace-nowrap text-muted">{unit}</span>
        </span>
    );
}

function Preview({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-0.5 break-all">{children}</dd>
        </div>
    );
}
