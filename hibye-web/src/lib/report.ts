import type { BadgeTone } from '@/components/ui/Badge';
import type { InquiryCheck } from './homepage';
import { kstDate, kstTime } from './schedule';

// 개선안 리포트(시안 관리자PC_15-4 목록·15-5 작성) — 서버 reportModel·reportValidation과 같은 칸
export const REPORT_STATUSES = ['received', 'diagnosing', 'writing', 'review', 'sent', 'consulted', 'done'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
    received: '접수',
    diagnosing: '진단 중',
    writing: '작성 중',
    review: '검수',
    sent: '발송 완료',
    consulted: '상담 연결',
    done: '완료',
};
// 시안 색: 접수 파랑·진단/작성 주황·발송 초록·상담 회색
export const REPORT_STATUS_TONE: Record<ReportStatus, BadgeTone> = {
    received: 'info',
    diagnosing: 'pending',
    writing: 'pending',
    review: 'pending',
    sent: 'approved',
    consulted: 'neutral',
    done: 'approved',
};
// 작성 화면 단계 칩(1. 접수 … 7. 완료) — '진단 중'은 시안 이름 '정밀 진단'
export const REPORT_STEPS: { status: ReportStatus; label: string }[] = [
    { status: 'received', label: '접수' },
    { status: 'diagnosing', label: '정밀 진단' },
    { status: 'writing', label: '작성' },
    { status: 'review', label: '검수' },
    { status: 'sent', label: '발송' },
    { status: 'consulted', label: '상담 연결' },
    { status: 'done', label: '완료' },
];

export type ReportRow = {
    id: number;
    code: string;
    site_url: string;
    host: string;
    company: string | null;
    name: string;
    marketing: number;
    status: ReportStatus;
    assignee: number | null;
    reviewer: number | null;
    deadline: string; // YYYY-MM-DD
    sent_at: string | null;
    consulted_at: string | null;
    created_at: string;
    assignee_name: string | null;
    reviewer_name: string | null;
};

export const PRIORITIES = ['긴급', '권장', '선택'] as const;
export type Priority = (typeof PRIORITIES)[number];
export type DraftItem = { priority: Priority; page: string; label: string; now: string; fix: string; difficulty: string; owner: string; effect: string };
export type DraftCopy = { label: string; now: string; next: string };
export type ReportDraft = {
    potential: number | null;
    items: DraftItem[];
    code: { jsonld: string; faq: string; robots: string; llms: string };
    copy: DraftCopy[];
    summary?: { good: string; leak: string; risk: string }; // PDF 2쪽 한 장 요약
    scoring?: { seo: string; aeo: string; geo: string; entity: string }; // PDF 부록 채점 기준(진단이 채움)
};
export const emptyDraft = (): ReportDraft => ({ potential: null, items: [], code: { jsonld: '', faq: '', robots: '', llms: '' }, copy: [] });
export const emptyItem = (): DraftItem => ({ priority: '권장', page: '전체', label: '', now: '', fix: '', difficulty: '보통', owner: '개발자', effect: '' });

export type ReportDetail = ReportRow & {
    phone: string;
    email: string;
    memo: string | null;
    view_token: string | null;
    updated_at: string;
    check: InquiryCheck | null;
    draft: ReportDraft | null;
};

// 'MM.DD' — 마감은 'YYYY-MM-DD' 그대로, 신청·발송 시각(ISO)은 KST 날짜로
export const mmdd = (v: string | null) => (!v ? '' : (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : kstDate(v)).slice(5).replace('-', '.'));
export const mmddTime = (iso: string) => `${mmdd(iso)} ${kstTime(iso)}`;

// 연락처·이메일 가림(시안 010-****-0000, h***@example.co.kr) — 화면에서 '보기'로 펼침
export const maskPhone = (p: string) => p.replace(/^(\d{2,3})-?(\d{3,4})-?(\d{4})$/, '$1-****-$3');
export const maskEmail = (e: string) => e.replace(/^(.)[^@]*@/, '$1***@');

// kind: 'diagnose'면 진단 실패 문구
export function reportErrorText(reason?: string, kind: 'save' | 'diagnose' = 'save') {
    if (reason === 'Not found' && kind === 'diagnose') return '진단 서버가 요청을 받지 않았어요. 개발 담당자에게 알려 주세요.';
    if (reason === 'Report changed') return '다른 사람이 먼저 저장했어요. 새로고침한 뒤 다시 저장해 주세요.';
    if (reason === 'Diagnose unavailable') return '진단 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    if (['Diagnose failed', 'Invalid url', 'Fetch failed', 'Unreachable', 'Timeout', 'Blocked', 'Not html'].includes(reason ?? '')) return '사이트를 불러오지 못했어요. 주소가 열리는지 확인해 주세요.';
    if (reason === 'Invalid field') return '입력값을 확인해 주세요.';
    if (reason === 'Report not ready') return "항목별 수정안이 있어야 보낼 수 있어요. '다시 진단'으로 초안을 만들어 주세요.";
    if (reason === 'Mail failed') return '메일을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    // 모르는 사유는 코드도 같이 보여 줌(원인 찾기 쉽게)
    return `${kind === 'diagnose' ? '진단하지 못했어요' : '저장하지 못했어요'}. 잠시 뒤 다시 시도해 주세요.${reason ? ` (${reason})` : ''}`;
}

// 목록 탭 묶음(사용자 결정 12-17) — 서버 reportModel GROUPS와 같음. '완료'는 전체에서만
export type ReportGroup = 'active' | 'sent' | 'consulted';
export const REPORT_GROUPS: { key: ReportGroup; label: string; statuses: ReportStatus[] }[] = [
    { key: 'active', label: '처리 중', statuses: ['received', 'diagnosing', 'writing', 'review'] },
    { key: 'sent', label: '발송 완료', statuses: ['sent'] },
    { key: 'consulted', label: '상담 연결', statuses: ['consulted'] },
];
