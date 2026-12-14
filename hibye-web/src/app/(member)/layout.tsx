import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/AppShell';

// 로그인 후 화면(근태·일정·업무·관리·마이페이지) — 사이드바 공통 틀
export default function MemberLayout({ children }: { children: ReactNode }) {
    return <AppShell>{children}</AppShell>;
}
