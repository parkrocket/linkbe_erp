'use client';

import { createContext, useContext, type ReactNode } from 'react';

// 메뉴 '수정' 권한 — 페이지(서버)가 한 번 정해 넘기면 그 화면의 버튼·팝업이 함께 씀
// false(보기만)면 추가·저장·삭제·상태 변경 버튼을 숨김(서버 requireMenu도 막음). 감싸지 않은 화면은 true
const Ctx = createContext(true);

export function CanEdit({ value, children }: { value: boolean; children: ReactNode }) {
    return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useCanEdit = () => useContext(Ctx);
