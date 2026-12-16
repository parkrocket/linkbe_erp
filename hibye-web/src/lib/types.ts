import type { Perms } from './perms';

// nodejs-server 응답 형태 (필요한 필드만 명시, 나머지는 unknown)

export type User = {
    user_id: string;
    user_name: string;
    cp_id: number;
    // 남은 연차(user_stip)·휴가(user_vaca) — DB DECIMAL이라 문자열로 올 수 있음
    user_stip?: number | string | null;
    user_vaca?: number | string | null;
    user_role?: 'member' | 'admin';
    user_status?: 'pending' | 'approved' | 'rejected' | 'inactive';
    perms?: Perms; // 메뉴별 보기/수정(lib/perms) — 서버 /users/auth가 계산
    [key: string]: unknown;
};

// lk_ctw(출퇴근) + lk_user 조인 행
export type GtwRecord = {
    user_id: string;
    user_name?: string;
    start_time: string | null;
    end_time: string | null;
    gtw_location: 'office' | 'home' | null;
    type?: string | null;
};

// 근태 종류 코드 (기존 API 값)
// quarter = 반반차(12-14 추가 — 0.25일, 오후 4시 퇴근만)
export type LeaveType = 'day' | 'half' | 'quarter' | 'vacation' | 'home';

// lk_vacation 행 (vacation/list)
export type VacationRecord = {
    id?: number;
    date: string;
    type: LeaveType;
    va_datetime?: string; // 신청 일시
    reason?: string | null; // 신청 사유(12-16)
    // 취소됨 탭(lk_vacation_cancelled)만
    cancelled_at?: string;
    cancel_reason?: string | null;
    cancelled_by_name?: string | null; // 관리자가 취소했을 때 이름(본인 취소는 null)
};
