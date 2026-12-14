import { redirect } from 'next/navigation';
import { legacyAdminPath } from '@/lib/adminNav';

// /admin — 관리 현황은 홈('/')으로 합침(리뉴얼 2단계). 예전 주소 /admin?tab=<탭>(Slack 알림·북마크)은 새 주소로
export default async function AdminRoute({ searchParams }: PageProps<'/admin'>) {
    const { tab } = await searchParams;
    redirect(legacyAdminPath(typeof tab === 'string' ? tab : undefined) ?? '/');
}
