import type { ReactNode } from 'react';
import { COPYRIGHT } from '@/components/layout/Footer';

// 로그인·회원가입(피그마 '관리자PC_22·23') — 검은 배경 가운데 파란 빛, 흰 카드 하나, 아래 한 줄
export default function PublicLayout({ children }: { children: ReactNode }) {
    return (
        <div className="flex min-h-dvh flex-col items-center bg-sidebar bg-[radial-gradient(ellipse_at_center,rgba(77,91,255,0.5),transparent_55%)] px-4">
            <main className="flex w-full flex-1 items-center justify-center py-12">{children}</main>
            <p className="pb-6 text-center text-xs text-muted">{COPYRIGHT}</p>
        </div>
    );
}
