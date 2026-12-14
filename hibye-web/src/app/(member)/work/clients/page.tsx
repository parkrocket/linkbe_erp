import type { Metadata } from 'next';
import { ClientsPlaceholder } from '@/components/work/clients/ClientList';

export const metadata: Metadata = { title: '거래처 접속정보 — hibye' };

// /work/clients — 권한·목록은 layout, 오른쪽은 업체 고르기 안내
export default function ClientsRoute() {
    return <ClientsPlaceholder />;
}
