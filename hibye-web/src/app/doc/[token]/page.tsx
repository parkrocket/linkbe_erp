import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { DocViewer } from '@/components/work/contract/DocViewer';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch } from '@/lib/api';
import { buildPrintDocument } from '@/lib/contract';

// 고객이 메일의 '견적서·계약서 보기' 링크로 여는 화면(로그인 없음) — 검색 노출·주소 전달 막음
export const metadata: Metadata = { title: '문서 보기 — 링크비', robots: { index: false, follow: false }, referrer: 'no-referrer' };

type Params = Promise<{ token: string }>;
type Doc = { kind: 'estimate' | 'contract'; title: string; css: string; html: string; expiresAt: string };

export default function Page({ params }: { params: Params }) {
    return (
        <Suspense fallback={<Skeleton className="mx-auto mt-10 h-96 w-full max-w-3xl" />}>
            <Body params={params} />
        </Suspense>
    );
}

async function Body({ params }: { params: Params }) {
    await connection(); // 요청 때마다 서버가 확인(끊긴 링크·열람 기록)
    const { token } = await params;
    const doc = /^[A-Za-z0-9_-]{43}$/.test(token) ? await apiFetch<{ doc: Doc }>(`/api/public/doc/${token}`).then(r => r.doc, () => null) : null;
    if (!doc) {
        return (
            <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-3 px-4 py-20 text-center">
                <h1 className="text-xl font-bold">문서를 열 수 없어요</h1>
                <p className="text-sm text-muted">링크 기간(30일)이 지났거나 보낸 쪽에서 링크를 끊었어요. 담당자에게 다시 보내 달라고 요청해 주세요.</p>
            </main>
        );
    }
    return <DocViewer label={doc.kind === 'contract' ? '계약서' : '견적서'} title={doc.title} html={buildPrintDocument(doc.css, doc.html, doc.title)} expiresAt={doc.expiresAt} />;
}
