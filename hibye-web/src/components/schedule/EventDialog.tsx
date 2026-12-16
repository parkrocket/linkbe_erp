'use client';

import { useState } from 'react';
import { Modal } from '@/components/leave/Modal';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { apiFetch } from '@/lib/api';
import {
    EVENT_KINDS,
    emptyForm,
    fromItem,
    scheduleErrorMessage,
    toEventPayload,
    validateEventForm,
    type CalendarItem,
    type EventErrors,
    type EventForm,
} from '@/lib/schedule';

type Editing = { mode: 'add'; date: string } | { mode: 'edit'; item: CalendarItem };

// 일정 추가·수정 — 하루 종일(여러 날) / 시간 지정, 메모 (서버도 같은 규칙으로 검사)
export function EventDialog({ editing, onClose, onSaved }: { editing: Editing; onClose: () => void; onSaved: (text: string) => void }) {
    const initial = editing.mode === 'add' ? emptyForm(editing.date) : fromItem(editing.item);
    const [form, setForm] = useState<EventForm>(initial);
    const [errors, setErrors] = useState<EventErrors>({});
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const set = <K extends keyof EventForm>(key: K, value: EventForm[K]) => {
        setForm(prev => {
            const next = { ...prev, [key]: value };
            // 시작 날짜를 끝보다 뒤로 옮기면 끝도 같이 (하루짜리 입력이 편하게)
            if (key === 'startDate' && next.endDate < next.startDate) next.endDate = next.startDate;
            return next;
        });
        if (errors[key]) setErrors(prev => ({ ...prev, [key]: undefined }));
    };
    const dirty = (Object.keys(form) as (keyof EventForm)[]).some(k => form[k] !== initial[k]);

    const save = async () => {
        setError('');
        const found = validateEventForm(form);
        setErrors(found);
        if (Object.keys(found).length) return;
        setSaving(true);
        try {
            if (editing.mode === 'add') {
                await apiFetch('/api/calendar/in', { method: 'POST', body: toEventPayload(form) });
                onSaved('일정을 추가했어요.');
            } else {
                await apiFetch('/api/calendar/update', { method: 'POST', body: { id: editing.item.id, ...toEventPayload(form) } });
                onSaved('일정을 수정했어요.');
            }
        } catch (e) {
            setError(scheduleErrorMessage(e));
            setSaving(false);
        }
    };

    return (
        <Modal
            open
            title={editing.mode === 'add' ? '일정 추가' : '일정 수정'}
            onClose={onClose}
            canClose={() => saving || !dirty || window.confirm('저장하지 않은 변경이 있어요. 닫을까요?')}
        >
            <div className="flex flex-col gap-4">
                <TextField
                    label="제목"
                    name="title"
                    maxLength={100}
                    value={form.title}
                    onChange={e => set('title', e.target.value)}
                    error={errors.title}
                />
                {/* 시안 25: 종류 칩 — 다시 누르면 해제(종류 없음) */}
                <div role="group" aria-label="종류" className="flex flex-col gap-2">
                    <span className="text-sm font-medium text-ink">종류</span>
                    <div className="flex flex-wrap gap-2">
                        {EVENT_KINDS.map(k => (
                            <button
                                key={k.value}
                                type="button"
                                aria-pressed={form.kind === k.value}
                                onClick={() => set('kind', form.kind === k.value ? '' : k.value)}
                                className={`rounded-lg border px-3.5 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-primary ${form.kind === k.value ? 'border-primary bg-primary-soft text-primary' : 'border-transparent bg-surface text-ink'}`}
                            >
                                {k.label}
                            </button>
                        ))}
                    </div>
                </div>
                {/* 시안: '하루 종일' 스위치(체크박스를 스위치 모양으로 — 키보드·화면 낭독기는 그대로) */}
                <label className="flex cursor-pointer items-center justify-end gap-2 text-[13px] text-muted">
                    <input type="checkbox" role="switch" checked={form.allDay} onChange={e => set('allDay', e.target.checked)} className="peer sr-only" />
                    <span
                        aria-hidden
                        className="relative h-5 w-9 rounded-full bg-line-strong transition-colors peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4"
                    />
                    하루 종일
                </label>
                <div className="grid grid-cols-2 gap-3">
                    <TextField
                        label="시작"
                        name="startDate"
                        type="date"
                        value={form.startDate}
                        onChange={e => set('startDate', e.target.value)}
                    />
                    <TextField
                        label="끝"
                        name="endDate"
                        type="date"
                        value={form.endDate}
                        onChange={e => set('endDate', e.target.value)}
                        error={errors.endDate}
                    />
                    {!form.allDay && (
                        <>
                            <TextField
                                label="시작 시각"
                                name="startTime"
                                type="time"
                                value={form.startTime}
                                onChange={e => set('startTime', e.target.value)}
                            />
                            <TextField
                                label="끝 시각"
                                name="endTime"
                                type="time"
                                value={form.endTime}
                                onChange={e => set('endTime', e.target.value)}
                                error={errors.endTime}
                            />
                        </>
                    )}
                </div>
                <TextField
                    label="참석자 (선택)"
                    name="attendees"
                    maxLength={200}
                    placeholder="예) 김링크, 이하이"
                    value={form.attendees}
                    onChange={e => set('attendees', e.target.value)}
                    error={errors.attendees}
                />
                <label className="flex flex-col gap-1 text-sm font-medium text-ink">
                    메모 (선택)
                    <textarea
                        rows={3}
                        maxLength={500}
                        value={form.description}
                        onChange={e => set('description', e.target.value)}
                        className="w-full resize-y rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary-soft"
                    />
                    {errors.description && <span className="text-xs font-normal text-rejected-fg">{errors.description}</span>}
                </label>
                {error && (
                    <p role="alert" className="text-sm text-rejected-fg">
                        {error}
                    </p>
                )}
                <p className="text-xs text-faint">근태(연차·반차·재택 등)는 여기서 만들지 않고 근태 신청으로 올려요.</p>
                <div className="grid grid-cols-2 gap-2">
                    <Button variant="secondary" disabled={saving} onClick={onClose}>
                        취소
                    </Button>
                    <Button disabled={saving} onClick={save}>
                        {saving ? '저장 중…' : editing.mode === 'add' ? '추가하기' : '저장'}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
