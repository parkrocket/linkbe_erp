// 계정·권한 › 변경 기록(피그마 36) — 종류 이름·배지 색·일시 (서버 models/auditModel.js KINDS와 같은 키)
import { kstDate, kstTime } from './schedule';

export type AuditItem = { id: string; at: string; kind: string; actor: string; text: string; where: string | null };

// tone: 배지 색 토큰(시안: 권한 = 보라, 비밀번호 열람·로그인 = 빨강, 근태 = 초록, 자동 = 회색, 연차·수정 = 주황)
export const AUDIT_KINDS = [
    { key: 'perm', label: '권한 변경', tone: 'bg-primary-soft text-primary' },
    { key: 'group', label: '권한 묶음', tone: 'bg-primary-soft text-primary' },
    { key: 'secret', label: '비밀번호 열람', tone: 'bg-rejected-bg text-rejected-fg' },
    { key: 'client', label: '접속정보 수정', tone: 'bg-pending-bg text-pending-fg' },
    { key: 'balance', label: '연차 조정', tone: 'bg-pending-bg text-pending-fg' },
    { key: 'leave', label: '근태 신청·취소', tone: 'bg-approved-bg text-approved-fg' },
    { key: 'grant', label: '연차 자동', tone: 'bg-surface text-muted' },
    { key: 'security', label: '로그인 보안', tone: 'bg-rejected-bg text-rejected-fg' },
] as const;

const byKey = Object.fromEntries(AUDIT_KINDS.map(k => [k.key, k]));
export const kindLabel = (kind: string): string => byKey[kind]?.label ?? kind;
export const kindTone = (kind: string): string => byKey[kind]?.tone ?? 'bg-surface text-muted';

// 'MM/DD HH:mm'(한국 시간)
export const atLabel = (iso: string) => `${kstDate(iso).slice(5).replace('-', '/')} ${kstTime(iso)}`;
