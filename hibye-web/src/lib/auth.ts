// 서버 컴포넌트 전용 — 현재 로그인 사용자 조회
// 토큰 검증은 API 서버가 하고, 여기서는 쿠키를 전달만 함 (JWT 비밀키는 API 서버에만)
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { apiFetch, ApiError } from './api';
import { PATH_HEADER } from '@/proxy';
import type { User } from './types';

type AuthResponse = { isAuth: boolean; user?: User };

// cache: 같은 요청 안에서 헤더·페이지가 각각 불러도 API는 한 번만 호출
export const getCurrentUser = cache(async (): Promise<User | null> => {
    const token = (await cookies()).get('x_auth')?.value;
    if (!token) return null;

    try {
        // 기존 API 계약: /users/auth는 body의 x_auth로 검증
        const res = await apiFetch<AuthResponse>('/api/users/auth', {
            method: 'POST',
            body: { x_auth: token },
            cookie: `x_auth=${token}`,
        });
        return res.isAuth && res.user ? res.user : null;
    } catch (error) {
        // 4xx는 인증 실패 → 비로그인. 5xx·네트워크 오류는 장애이므로 던져서 error.tsx가 안내
        // (장애를 로그아웃으로 위장하면 로그인한 사용자에게 소개 랜딩이 보임)
        if (error instanceof ApiError && error.status < 500) return null;
        throw error;
    }
});

// 헤더 '관리' 메뉴 배지 — 관리자일 때만 호출, 실패해도 헤더는 그려지도록 0
export const getAdminPendingCount = cache(async (): Promise<number> => {
    const token = (await cookies()).get('x_auth')?.value;
    if (!token) return 0;
    try {
        const res = await apiFetch<{ pendingCount: number }>('/api/admin/summary', { cookie: `x_auth=${token}` });
        return Number(res.pendingCount) || 0;
    } catch {
        return 0;
    }
});

// 경비 승인 권한자용 대기 경비 수 — 실패해도 헤더는 그려지도록 0
export const getWorkPendingCount = cache(async (): Promise<number> => {
    const token = (await cookies()).get('x_auth')?.value;
    if (!token) return 0;
    try {
        const res = await apiFetch<{ pendingExpenses: number }>('/api/work/summary', { cookie: `x_auth=${token}` });
        return Number(res.pendingExpenses) || 0;
    } catch {
        return 0;
    }
});

// 새 문의(상태 new) 건수 — 관리 대시보드·메뉴 배지. 실패하면 0(다른 건수 함수와 같음)
export const getNewInquiryCount = cache(async (): Promise<number> => {
    const token = (await cookies()).get('x_auth')?.value;
    if (!token) return 0;
    try {
        const res = await apiFetch<{ newInquiries: number }>('/api/admin/homepage/summary', { cookie: `x_auth=${token}` });
        return Number(res.newInquiries) || 0;
    } catch {
        return 0;
    }
});

// 홈페이지 권한자용 입금 대기 주문 수 — 실패해도 헤더는 그려지도록 0
export const getShopAwaitingCount = cache(async (): Promise<number> => {
    const token = (await cookies()).get('x_auth')?.value;
    if (!token) return 0;
    try {
        const res = await apiFetch<{ awaitingCount: number }>('/api/admin/shop/summary', { cookie: `x_auth=${token}` });
        return Number(res.awaitingCount) || 0;
    } catch {
        return 0;
    }
});

// 채용 '서류 검토' 대기 지원자 수(사이드바 '채용' 배지) — 관리자·홈페이지 권한자만 부름
export const getRecruitReviewCount = cache(async (): Promise<number> => {
    const token = (await cookies()).get('x_auth')?.value;
    if (!token) return 0;
    try {
        const res = await apiFetch<{ reviewCount: number }>('/api/admin/recruit/summary', { cookie: `x_auth=${token}` });
        return Number(res.reviewCount) || 0;
    } catch {
        return 0;
    }
});

// 개선안 리포트 '접수' 건수(사이드바 배지) — 문의 권한자만 부름
export const getReportReceivedCount = cache(async (): Promise<number> => {
    const token = (await cookies()).get('x_auth')?.value;
    if (!token) return 0;
    try {
        const res = await apiFetch<{ received: number }>('/api/admin/reports/summary', { cookie: `x_auth=${token}` });
        return Number(res.received) || 0;
    } catch {
        return 0;
    }
});

// 토큰 만료 등으로 로그인에 보낼 주소 — proxy가 넘긴 지금 주소로 돌아오게(없으면 fallback). 열린 이동 검사는 로그인 화면 safeRedirect
export async function loginPath(fallback: string): Promise<string> {
    const current = (await headers()).get(PATH_HEADER) ?? fallback;
    return `/login?redirect=${encodeURIComponent(current)}`;
}

// 위쪽 막대 'Slack 알림 연결됨'(시안 공통 틀) — 사이트 설정 권한자만 부름. 서버에 봇 토큰이 있으면 ok, 실패하면 null(표시 안 함)
export const getSlackState = cache(async (): Promise<'ok' | 'setup' | null> => {
    const token = (await cookies()).get('x_auth')?.value;
    if (!token) return null;
    try {
        const res = await apiFetch<{ items: { key: string; state: string }[] }>('/api/admin/integrations', { cookie: `x_auth=${token}` });
        const s = res.items.find(i => i.key === 'slack')?.state;
        return s === 'ok' || s === 'setup' ? s : null;
    } catch {
        return null;
    }
});
