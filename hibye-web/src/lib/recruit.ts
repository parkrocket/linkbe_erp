// 채용 — 관리 API(/api/admin/recruit) 응답 모양·라벨·계산 (서버 utils/recruitValidation.js와 같은 목록)
export const JOB_GROUPS = ['개발', '디자인', '기획', '마케팅', '경영지원', '기타'] as const;
export const EMPLOYMENT_TYPES = ['정규직', '계약직', '인턴', '프리랜서'] as const;
export const STAGES = ['review', 'interview', 'task', 'pass', 'fail'] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = { review: '서류 검토', interview: '면접', task: '과제', pass: '합격', fail: '불합격' };
export const STAGE_TONE: Record<Stage, 'pending' | 'approved' | 'rejected' | 'info' | 'neutral'> = {
    review: 'pending',
    interview: 'info',
    task: 'info',
    pass: 'approved',
    fail: 'neutral',
};
export type JobStatus = 'draft' | 'open' | 'closed';
export const JOB_STATUS_LABEL: Record<JobStatus, string> = { open: '모집중', closed: '마감', draft: '임시저장' };
export const JOB_STATUS_TONE: Record<JobStatus, 'approved' | 'neutral' | 'pending'> = { open: 'approved', closed: 'neutral', draft: 'pending' };
export const DEFAULT_STAGES = ['서류', '실무 면접', '과제', '최종 면접', '처우 협의'];

export type Job = {
    id: number;
    title: string;
    jobGroup: string;
    career: string;
    employmentType: string;
    duties: string;
    requirements: string;
    preferred: string;
    conditions: string;
    periodType: 'always' | 'deadline';
    deadline: string | null;
    autoClose: boolean;
    stages: string[];
    wantPortfolio: boolean;
    wantIntro: boolean;
    notifyEmail: string;
    status: JobStatus;
    publishedAt: string | null;
    applicantCount?: number;
    reviewCount?: number;
};
export type ApplicantCard = { id: number; name: string; careerNote: string; stage: Stage; fileCount: number; createdAt: string };
export type ApplicantDetail = ApplicantCard & {
    jobId: number;
    email: string;
    phone: string;
    intro: string;
    portfolioUrl: string;
    adminMemo: string;
    files: { id: number; name: string; size: number }[];
};

export const periodLabel = (j: Pick<Job, 'periodType' | 'deadline'>) => (j.periodType === 'always' || !j.deadline ? '상시 채용' : `~ ${j.deadline.replaceAll('-', '.')}`);

// 오늘 KST 날짜 YYYY-MM-DD (서버 화면에서 한 번 계산해 넘김)
export const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

// 마감일까지 남은 날(날짜끼리, 시간대 무관)
export const dDay = (deadline: string, today: string) => Math.round((Date.parse(`${deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);

// 등록·수정 폼 값
export type JobForm = Omit<Job, 'id' | 'status' | 'publishedAt' | 'applicantCount' | 'reviewCount' | 'deadline'> & { deadline: string };
export const emptyJobForm = (): JobForm => ({
    title: '',
    jobGroup: '개발',
    career: '',
    employmentType: '정규직',
    duties: '',
    requirements: '',
    preferred: '',
    conditions: '',
    periodType: 'always',
    deadline: '',
    autoClose: true,
    stages: [...DEFAULT_STAGES],
    wantPortfolio: true,
    wantIntro: true,
    notifyEmail: '',
});
export const toJobForm = (j: Job): JobForm => ({ ...emptyJobForm(), ...j, deadline: j.deadline ?? '' });

// 서버로 보낼 값 — 상시면 마감일 비움, 칩 정리
export const toJobPayload = (f: JobForm, publish: boolean) => ({
    ...f,
    deadline: f.periodType === 'deadline' ? f.deadline : '',
    stages: f.stages.map(s => s.trim()).filter(Boolean),
    publish,
});

// 서버 오류 → 안내 문구
export const recruitErrorText = (error: string | undefined) =>
    ({
        'Invalid title': '공고 제목을 적어 주세요(200자 이내).',
        'Invalid deadline': '마감일을 골라 주세요.',
        'Invalid stages': '전형은 10개까지, 각 20자 이내로 적어 주세요(쉼표 없이).',
        'Invalid notifyEmail': '알림 메일 주소 형식을 확인해 주세요.',
        'Has applicants': '지원자가 있는 공고는 삭제할 수 없어요. 마감해 주세요.',
        'Stage changed': '그사이 다른 사람이 단계를 바꿨어요. 화면을 새로 불러왔어요.',
    })[error ?? ''] ?? '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
