'use client';

import { useState } from 'react';
import { Modal } from '@/components/leave/Modal';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import type { RunAction } from './useAdminUsers';
import { useCanEdit } from '@/components/ui/CanEdit';
import { changeStatus, joinedAt, type AdminUser } from './adminApi';

// 가입 승인 탭 — 승인은 바로, 거절은 확인 후
export function PendingTab({ users, run }: { users: AdminUser[]; run: RunAction }) {
    const [rejectTarget, setRejectTarget] = useState<AdminUser | null>(null);
    const canEdit = useCanEdit(); // 보기 권한만이면 승인·거절 숨김

    if (!users.length) return <EmptyState tone="done" message="승인을 기다리는 가입 신청이 없어요" desc="새 신청이 오면 여기와 Slack #hibye-관리로 알려 드려요." />;

    return (
        <>
            {/* 시안 '관리자PC_10_가입_승인' — 신청자·연락처·신청일 표, [승인] [거절] */}
            <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] text-left text-sm">
                    <caption className="sr-only">가입 신청 목록</caption>
                    <thead className="text-xs text-muted [&_th]:bg-surface [&_th:first-child]:rounded-l-lg [&_th:last-child]:rounded-r-lg">
                        <tr>
                            <th scope="col" className="px-4 py-3 font-medium">신청자</th>
                            <th scope="col" className="px-4 py-3 font-medium">연락처</th>
                            <th scope="col" className="px-4 py-3 font-medium">신청일</th>
                            <th scope="col" className="px-4 py-3">
                                <span className="sr-only">조치</span>
                            </th>
                        </tr>
                    </thead>
                    <tbody className="[&_tr]:border-b [&_tr]:border-surface [&_tr:last-child]:border-0">
                        {users.map(u => (
                            <tr key={u.mb_no}>
                                <td className="px-4 py-3.5">
                                    <span className="font-bold">{u.user_name}</span>
                                    <span className="ml-2 text-xs text-faint">{u.user_id}</span>
                                </td>
                                <td className="px-4 py-3.5 tabular-nums">{u.user_phone ?? '-'}</td>
                                <td className="px-4 py-3.5 tabular-nums">{joinedAt(u.user_datetime)}</td>
                                <td className="px-4 py-3.5">
                                    <div className="flex justify-end gap-2">
                                        {canEdit && <>
                                        <Button className="px-4 py-2 text-[13px]" onClick={() => run(() => changeStatus(u.mb_no, 'approved'), `${u.user_name}님을 승인했어요.`)}>
                                            승인
                                        </Button>
                                        <Button variant="secondary" className="border-rejected-fg/40 px-4 py-2 text-[13px] text-rejected-fg" onClick={() => setRejectTarget(u)}>
                                            거절
                                        </Button>
                                        </>}
                                    </div>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <Modal open={rejectTarget !== null} title="가입을 거절할까요?" size="sm" onClose={() => setRejectTarget(null)}>
                {rejectTarget && (
                    <div className="flex flex-col gap-5">
                        <p className="text-sm">
                            <b>{rejectTarget.user_name}</b>({rejectTarget.user_id})님의 가입을 거절해요. 같은 이메일로는 다시 가입할 수
                            없고, 필요하면 직원 관리에서 다시 승인할 수 있어요.
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                            <Button variant="secondary" onClick={() => setRejectTarget(null)}>
                                닫기
                            </Button>
                            <Button
                                variant="danger"
                                onClick={async () => {
                                    const target = rejectTarget;
                                    setRejectTarget(null);
                                    await run(() => changeStatus(target.mb_no, 'rejected'), `${target.user_name}님의 가입을 거절했어요.`);
                                }}
                            >
                                거절하기
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>
        </>
    );
}
