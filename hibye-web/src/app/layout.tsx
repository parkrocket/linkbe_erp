import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
    title: 'hibye — 링크비 구성원 관리 플랫폼',
    description: '링크비 구성원을 위한 근태·일정·업무·관리 플랫폼',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
    return (
        <html lang="ko">
            <head>
                {/* Pretendard 가변 폰트 (CDN) */}
                <link
                    rel="stylesheet"
                    href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard/dist/web/variable/pretendardvariable.css"
                />
            </head>
            <body className="flex min-h-screen flex-col">
                {/* 공통 틀은 그룹별 layout: 로그인 후 화면 = AppShell(사이드바), 로그인·가입 = Header·Footer, 첫 화면 랜딩은 자체 틀 */}
                {children}
            </body>
        </html>
    );
}
