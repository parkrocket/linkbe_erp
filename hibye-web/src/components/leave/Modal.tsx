'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

type Props = {
    open: boolean;
    title: string;
    onClose: () => void;
    children: ReactNode;
    size?: 'sm' | 'md' | 'lg';
    // side: 오른쪽에서 열리는 패널(시안 '경비 기안'·'경비' 상세) — 화면 높이 전체, size lg면 넓게(계정 권한 편집)
    // false를 반환하면 닫지 않음 (저장 안 된 변경 확인 등) — X·배경 클릭·Esc 모두 적용
    canClose?: () => boolean;
    side?: boolean;
};

// sm: 짧은 확인 팝업(시안 400px)
const SIZE_CLASS = { sm: 'max-w-[25rem]', md: 'max-w-md', lg: 'max-w-xl' };

// 브라우저 기본 <dialog> — Esc 닫기·포커스 가두기·배경 비활성화를 네이티브로 처리
export function Modal({ open, title, onClose, children, size = 'md', canClose, side = false }: Props) {
    const ref = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        if (open && !dialog.open) dialog.showModal();
        if (!open && dialog.open) dialog.close();
    }, [open]);

    const requestClose = () => {
        if (!canClose || canClose()) onClose();
    };

    return (
        <dialog
            ref={ref}
            onClose={onClose}
            // Esc: 닫기 전에 확인 (취소하면 기본 닫기 막음)
            onCancel={event => canClose && !canClose() && event.preventDefault()}
            aria-labelledby="modal-title"
            // 배경(백드롭) 클릭 시 닫기
            onClick={event => event.target === ref.current && requestClose()}
            className={`${side ? `my-0 mr-0 ml-auto h-dvh max-h-dvh w-full ${size === 'lg' ? 'max-w-[32rem]' : 'max-w-[26.25rem]'} rounded-none` : `m-auto w-[calc(100%-2rem)] ${SIZE_CLASS[size]} rounded-3xl`} bg-white p-0 text-ink shadow-xl backdrop:bg-ink/40`}
        >
            {/* 제목은 고정, 본문만 스크롤 — 스크롤바는 팝업 가장자리 쪽(mr-1.5)에 두고 내용과 18px 띄움
                (팝업마다 스크롤 영역을 따로 만들지 않음 — 모든 팝업 같은 간격) */}
            <div className={`flex flex-col ${side ? 'h-full' : 'max-h-[85vh]'}`}>
                <div className="flex shrink-0 items-center justify-between px-6 pt-6 pb-5 sm:px-8 sm:pt-8">
                    <h2 id="modal-title" className="text-xl font-bold">
                        {title}
                    </h2>
                    <button
                        type="button"
                        aria-label="닫기"
                        onClick={requestClose}
                        className="rounded-md p-1 text-muted hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-primary"
                    >
                        <X className="size-5" />
                    </button>
                </div>
                <div className="mr-1.5 min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6 pl-6 pr-[18px] sm:pb-8 sm:pl-8 sm:pr-[26px]">{children}</div>
            </div>
        </dialog>
    );
}
