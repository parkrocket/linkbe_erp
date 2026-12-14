import type { Metadata } from 'next';
import Link from 'next/link';
import { ShellLogo } from '@/components/layout/ShellParts';
import { RegisterForm } from './RegisterForm';

export const metadata: Metadata = { title: '회원가입 — hibye' };

// /register — 공개 페이지. 가입은 승인 대기로 저장되고 관리자 승인 후 로그인 가능
export default function RegisterPage() {
    return (
        <div className="w-full max-w-[27.5rem] rounded-3xl bg-white p-7 sm:p-11">
            <ShellLogo dark={false} />
            <h1 className="mt-6 text-[26px] font-bold tracking-tight">회원가입</h1>
            <p className="mt-2 mb-6 text-sm text-muted">가입 신청을 보내면 관리자가 확인 후 승인해요.</p>
            <RegisterForm />
            <p className="mt-5 text-center text-sm text-muted">
                이미 계정이 있나요?{' '}
                <Link href="/login" className="font-semibold text-primary hover:underline">
                    로그인
                </Link>
            </p>
        </div>
    );
}
