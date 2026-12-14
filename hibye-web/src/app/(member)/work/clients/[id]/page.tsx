import type { Metadata } from 'next';
import { ClientDetail } from '@/components/work/clients/ClientDetail';

export const metadata: Metadata = { title: '거래처 접속정보 — hibye' };

// /work/clients/[id] — 업체 상세(항목·첨부·메모·기록). 권한·왼쪽 목록은 layout
export default async function ClientRoute({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <ClientDetail key={id} id={id} />;
}
