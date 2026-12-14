'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

// 상세 팝업 열림 상태 — 주소 ?open=<id>(통합 검색에서 옴) 또는 화면 안 클릭. 닫으면 주소의 ?open도 지움
// useSearchParams를 쓰므로 부르는 화면은 Suspense 안이어야 함(/admin/homepage/[menu] page가 감쌈)
export function useOpenParam(): [number | null, (id: number | null) => void] {
    const params = useSearchParams();
    const pathname = usePathname();
    const router = useRouter();
    const raw = params.get('open');
    const urlId = raw && /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
    const [local, setLocal] = useState<number | null>(null);
    const set = (id: number | null) => {
        setLocal(id);
        if (id === null && urlId !== null) router.replace(pathname, { scroll: false });
    };
    return [local ?? urlId, set];
}
