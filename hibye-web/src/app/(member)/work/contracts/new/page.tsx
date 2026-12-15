import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { Skeleton } from '@/components/ui/Skeleton';
import { ContractForm } from '@/components/work/contract/ContractForm';
import { NoPermission } from '@/components/layout/NoPermission';
import { can } from '@/lib/perms';
import { getCurrentUser } from '@/lib/auth';

export const metadata: Metadata = { title: '새 계약 — hibye' };

// /work/contracts/new — 새 견적·계약서 작성. ?from=<계약 id>면 그 계약을 복사해 채움
export default function NewContractRoute({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
    return (
        <Suspense fallback={<Skeleton className="mx-auto mt-10 h-96 w-full max-w-page" />}>
            <NewContract searchParams={searchParams} />
        </Suspense>
    );
}

async function NewContract({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
    const user = await getCurrentUser();
    if (!user) redirect('/login?redirect=/work/contracts/new');
    if (!can(user.perms, 'contracts')) return <NoPermission menu="contracts" />;
    if (!can(user.perms, 'contracts', 'edit')) redirect('/work/contracts'); // 보기 권한만이면 새로 만들기 대신 목록
    const from = Number((await searchParams).from);
    const copyFromId = Number.isInteger(from) && from > 0 ? from : undefined;
    return (
        <>
            <main className="flex w-full flex-1 flex-col gap-4 px-4 py-6 lg:gap-5 lg:px-10 lg:py-8">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight lg:text-[28px]">{copyFromId ? '새 계약 (복사)' : '새 계약'}</h1>
                    <p className="mt-1.5 text-sm text-muted">견적서·계약서를 한 번에 써요. 합계·계약금·완료금·입금액을 넣으면 부가세·총액·미수가 자동으로 계산돼요.</p>
                </div>
                <ContractForm copyFromId={copyFromId} />
            </main>
        </>
    );
}
