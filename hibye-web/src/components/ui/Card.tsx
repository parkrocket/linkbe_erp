import type { ReactNode } from 'react';

type Props = {
    title?: string;
    action?: ReactNode;
    className?: string;
    children: ReactNode;
};

// 기본 카드(디자인 가이드: 흰 바탕·테두리 없음·모서리 16·안쪽 24) — 제목 + 우측 액션(더보기 등)
export function Card({ title, action, className = '', children }: Props) {
    return (
        <section className={`rounded-(--radius-card) bg-white p-5 lg:p-6 ${className}`}>
            {(title || action) && (
                <div className="mb-4 flex items-center justify-between gap-2">
                    {title && <h2 className="text-[17px] font-bold text-ink">{title}</h2>}
                    {action}
                </div>
            )}
            {children}
        </section>
    );
}
