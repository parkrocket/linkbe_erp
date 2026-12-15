'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useOpenParam } from '@/components/admin/homepage/useOpenParam';
import { useApiData } from '@/components/dashboard/useApiData';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { TABLE_CARD, TBODY, THEAD } from '@/components/ui/ListParts';
import { Skeleton } from '@/components/ui/Skeleton';
import type { Account, PermGroup } from '@/lib/accounts';
import { apiFetch } from '@/lib/api';
import { PermissionPanel } from './PermissionPanel';

const STATUS = { approved: ['활성', 'approved'], pending: ['대기', 'pending'], inactive: ['비활성', 'neutral'] } as const;
const CHIP = 'inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap';

// 계정·권한 › 직원 계정(피그마 '관리자PC_29') — 사람별 묶음·개별 조정 요약, 수정 → 오른쪽 패널(31), 승인 대기는 바로 승인
export function AccountList({ myEmail }: { myEmail: string }) {
    const router = useRouter();
    const users = useApiData<{ users: Account[] }>('/api/admin/permissions/users', undefined, 'GET');
    const groups = useApiData<{ groups: PermGroup[] }>('/api/admin/permissions/groups', undefined, 'GET');
    const [opened, setOpened] = useOpenParam();
    const [error, setError] = useState('');

    if (users.state.status === 'loading' || groups.state.status === 'loading') return <Skeleton className="h-96 w-full" />;
    if (users.state.status === 'error' || groups.state.status === 'error') return <ErrorState onRetry={() => (users.reload(), groups.reload())} />;
    const list = users.state.data.users;
    const allGroups = groups.state.data.groups;
    const name = (id: number) => allGroups.find(g => g.id === id)?.name;
    const current = list.find(u => u.mbNo === opened);

    const approve = async (u: Account) => {
        setError('');
        try {
            await apiFetch(`/api/admin/users/${u.mbNo}/status`, { method: 'POST', body: { status: 'approved' } });
            users.reload();
            router.refresh(); // 사이드바 가입 승인 배지
        } catch {
            setError(`${u.name}님을 승인하지 못했어요. 잠시 뒤 다시 시도해 주세요.`);
        }
    };

    return (
        <div className="flex flex-col gap-4 lg:gap-5">
            {error && (
                <p role="alert" className="rounded-lg bg-rejected-bg px-3 py-2 text-sm text-rejected-fg">
                    {error}
                </p>
            )}
            <div className={`${TABLE_CARD} overflow-x-auto`}>
                <table className="w-full min-w-[56rem] text-sm">
                    <thead className={THEAD}>
                        <tr>
                            <th className="text-left">이름</th>
                            <th className="text-left">부서</th>
                            <th className="text-left">권한 (여러 개 가능)</th>
                            <th className="text-left">2단계 인증</th>
                            <th className="text-left">상태</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody className={TBODY}>
                        {list.map(u => (
                            <tr key={u.mbNo}>
                                <td>
                                    <span className="font-bold">{u.name}</span>
                                    <span className="ml-2 text-xs text-faint">{u.email}</span>
                                </td>
                                <td className="whitespace-nowrap">{u.dept ?? '-'}</td>
                                <td>
                                    <span className="flex flex-wrap items-center gap-1.5">
                                        {u.status === 'pending' ? (
                                            <span className={`${CHIP} bg-pending-bg text-pending-fg`}>승인 대기</span>
                                        ) : u.isSuper ? (
                                            <span className={`${CHIP} bg-primary-soft text-primary`}>최고 관리자</span>
                                        ) : (
                                            <>
                                                <span className={`${CHIP} bg-surface text-muted`}>직원</span>
                                                {u.groupIds.map(id => (
                                                    <span key={id} className={`${CHIP} bg-primary-soft text-primary`}>
                                                        {name(id)}
                                                    </span>
                                                ))}
                                                {u.email !== myEmail && (
                                                    <button type="button" onClick={() => setOpened(u.mbNo)} className="text-[11px] font-semibold text-primary hover:underline">
                                                        + 권한
                                                    </button>
                                                )}
                                                {(u.extraCount > 0 || u.removedCount > 0) && (
                                                    <span className={`${CHIP} bg-pending-bg text-pending-fg`}>
                                                        개별{u.extraCount > 0 && ` +${u.extraCount}`}
                                                        {u.removedCount > 0 && ` −${u.removedCount}`}
                                                    </span>
                                                )}
                                            </>
                                        )}
                                    </span>
                                </td>
                                {/* 2단계 인증(Slack DM 번호) — 최고 관리자는 필수 */}
                                <td className={u.twoFactor ? '' : 'text-muted'}>{u.status === 'pending' ? '—' : u.isSuper ? '사용(필수)' : u.twoFactor ? '사용' : '미사용'}</td>
                                <td>
                                    <Badge tone={STATUS[u.status][1]}>{STATUS[u.status][0]}</Badge>
                                </td>
                                <td className="text-right">
                                    {u.status === 'pending' ? (
                                        <Button className="px-4 py-2 text-[13px]" onClick={() => approve(u)}>
                                            승인
                                        </Button>
                                    ) : u.email === myEmail ? (
                                        <span className="text-xs text-muted">나</span>
                                    ) : (
                                        <Button variant="secondary" className="px-4 py-2 text-[13px]" onClick={() => setOpened(u.mbNo)}>
                                            수정
                                        </Button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <section className="rounded-(--radius-card) bg-white p-5 lg:p-6">
                <h2 className="text-[15px] font-bold">권한 정하는 방법</h2>
                <ul className="mt-2 flex flex-col gap-1.5 text-[13px] text-muted">
                    <li>· 가입 승인되면 모두 &quot;직원&quot; 권한을 받아요: 홈 · 근태 · 일정 · 경비(내 것).</li>
                    <li>· 일하는 범위에 맞춰 영업 · 상담 / 콘텐츠 · 디자인 / 인사 / 경영지원 권한을 더해요. 여러 개를 함께 줄 수 있어요.</li>
                    <li>· 최고 관리자는 모든 메뉴와 사이트 설정 · 계정 · 권한 · 암호화 키를 다뤄요. 자기 자신의 권한은 바꿀 수 없어요.</li>
                </ul>
            </section>
            {current && current.email !== myEmail && current.status !== 'pending' && (
                <PermissionPanel
                    key={current.mbNo}
                    account={current}
                    groups={allGroups}
                    onClose={() => setOpened(null)}
                    onSaved={() => (setOpened(null), users.reload(), router.refresh())}
                />
            )}
        </div>
    );
}
