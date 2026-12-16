'use client';

import { useRef } from 'react';
import { Button } from '@/components/ui/Button';
import { PrintFrame, printFrame } from './PrintView';

const UNTIL = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' });

// 고객용 문서 보기 — 보낸 그대로(스크립트 막힌 iframe) + 인쇄·PDF 저장
export function DocViewer({ label, title, html, expiresAt }: { label: string; title: string; html: string; expiresAt: string }) {
    const box = useRef<HTMLDivElement>(null);
    return (
        <main className="mx-auto flex w-full max-w-page flex-1 flex-col gap-4 px-4 py-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <p className="text-sm font-semibold text-primary">링크비 {label}</p>
                    <p className="mt-0.5 text-xs text-muted">이 링크는 {UNTIL.format(new Date(expiresAt))}까지 열 수 있어요. 인쇄 창에서 &lsquo;PDF로 저장&rsquo;을 고르면 파일로 받을 수 있어요.</p>
                </div>
                <Button onClick={() => printFrame(box.current, title)}>인쇄 · PDF 저장</Button>
            </div>
            <div ref={box}>
                <PrintFrame html={html} title={`${label} 보기`} />
            </div>
        </main>
    );
}
