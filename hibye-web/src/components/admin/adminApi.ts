import type { BadgeTone } from '@/components/ui/Badge';
import { apiFetch } from '@/lib/api';
import type { BalanceChange } from '@/lib/balance';
import type { ProfileForm } from '@/lib/profile';
import { toProfilePayload } from '@/lib/profile';

// 관리자 API 형태 (nodejs-server adminController)
export type AdminUser = {
    mb_no: number;
    user_id: string;
    user_name: string;
    user_phone: string | null;
    user_role: 'member' | 'admin';
    user_status: 'pending' | 'approved' | 'rejected' | 'inactive';
    user_datetime: string;
    dept_id: number | null;
    position_id: number | null;
    last_login_ip: string | null; // 마지막 가입·로그인 IP (IP 차단용)
    last_login_at: string | null;
};

// 승인 안 된 가입 신청(대기·거절)만 완전 삭제
export const deleteApplicant = (mbNo: number) => apiFetch(`/api/admin/users/${mbNo}`, { method: 'DELETE' });

// hibye.kr 접속 차단 IP
export type BlockedIp = { id: number; ip: string; reason: string; mbNo: number | null; targetName: string | null; creatorName: string; createdAt: string; expiresAt: string | null };
export type LoginProtect = { autoBlock: boolean; maxFails: number; windowMin: number; blockMin: number; newDeviceAlert: boolean };
export const saveLoginProtect = (v: LoginProtect) => apiFetch('/api/admin/login-protect', { method: 'POST', body: v });
export const blockIp = (ip: string, reason: string, mbNo?: number) => apiFetch('/api/admin/blocked-ips', { method: 'POST', body: { ip, reason, mbNo } });
export const unblockIp = (id: number) => apiFetch(`/api/admin/blocked-ips/${id}`, { method: 'DELETE' });

export const STATUS_LABEL: Record<AdminUser['user_status'], string> = {
    pending: '승인 대기',
    approved: '승인',
    rejected: '거절',
    inactive: '비활성',
};

// 상태 배지 색 — 직원 목록·상세 팝업 공통
export const STATUS_TONE: Record<AdminUser['user_status'], BadgeTone> = {
    pending: 'pending',
    approved: 'approved',
    rejected: 'rejected',
    inactive: 'neutral',
};

export const changeStatus = (mbNo: number, status: AdminUser['user_status']) =>
    apiFetch(`/api/admin/users/${mbNo}/status`, { method: 'POST', body: { status } });

// 직원별 권한 부여·해제 (hibye 관리자만)
export const changePermission = (mbNo: number, name: 'homepage_access' | 'work_doc_access' | 'expense_approver' | 'client_secret_access', on: boolean) =>
    apiFetch(`/api/admin/users/${mbNo}/permission`, { method: 'POST', body: { name, on } });

export const changeRole = (mbNo: number, role: AdminUser['user_role']) =>
    apiFetch(`/api/admin/users/${mbNo}/role`, { method: 'POST', body: { role } });

// 연차·휴가 일괄 조정 — 이름(name)은 화면 표시용이라 빼고 전송
export const saveBalances = (reason: string, changes: BalanceChange[]) =>
    apiFetch<{ ok: boolean; changed: number }>('/api/admin/balances', {
        method: 'POST',
        body: {
            reason,
            changes: changes.map(c => ({ mbNo: c.mbNo, stip: c.stip, vaca: c.vaca, expectedStip: c.expectedStip, expectedVaca: c.expectedVaca })),
        },
    });

// 직원 인사 정보 저장 (전체 덮어쓰기)
export const saveProfile = (mbNo: number, form: ProfileForm) =>
    apiFetch(`/api/admin/users/${mbNo}/profile`, { method: 'POST', body: toProfilePayload(form) });

// 부서·직급 목록 (GET /api/admin/org)
export type OrgKind = 'departments' | 'positions';
export type OrgItem = { id: number; name: string; sort_order: number; member_count: number };
export type OrgLists = Record<OrgKind, OrgItem[]>;

export const createOrgItem = (kind: OrgKind, name: string) => apiFetch(`/api/admin/org/${kind}`, { method: 'POST', body: { name } });
export const renameOrgItem = (kind: OrgKind, id: number, name: string) =>
    apiFetch(`/api/admin/org/${kind}/${id}`, { method: 'POST', body: { name } });
export const moveOrgItem = (kind: OrgKind, id: number, direction: 'up' | 'down') =>
    apiFetch(`/api/admin/org/${kind}/${id}/move`, { method: 'POST', body: { direction } });
export const deleteOrgItem = (kind: OrgKind, id: number) => apiFetch(`/api/admin/org/${kind}/${id}`, { method: 'DELETE' });

// 관리자 대신 취소 (오늘 이후, 사유 필수)
export const cancelLeaveByAdmin = (id: number, reason: string) =>
    apiFetch(`/api/admin/leaves/${id}/cancel`, { method: 'POST', body: { reason } });

const DATE = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'short', day: 'numeric' });
export const joinedAt = (value: string) => (value ? DATE.format(new Date(value)) : '-');
