// 채용공고·지원서 검증 — 지원서는 공개 양식이라 서버에서 최종 확인(화면 검사와 같은 규칙)
const JOB_GROUPS = ['개발', '디자인', '기획', '마케팅', '경영지원', '기타'];
const EMPLOYMENT_TYPES = ['정규직', '계약직', '인턴', '프리랜서'];
const STAGES = ['review', 'interview', 'task', 'pass', 'fail'];
const STATUSES = ['draft', 'open', 'closed'];
// 인재풀 관심 분야(새 linkbe.kr 인재풀 등록 화면과 같은 목록)
const INTERESTS = ['디자인', '개발', '기획', '마케팅', '퍼블리싱', '기타'];
const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RULE = /^[0-9-]{9,20}$/;
const DATE_RULE = /^\d{4}-\d{2}-\d{2}$/;

// 브라우저는 줄바꿈을 CRLF로 보냄 → LF로 맞춰 셈
const text = v => (typeof v === 'string' ? v.trim().replace(/\r\n?/g, '\n') : '');
const validDate = s => DATE_RULE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
const flag = v => v === true || v === 1 || v === '1';

exports.JOB_GROUPS = JOB_GROUPS;
exports.EMPLOYMENT_TYPES = EMPLOYMENT_TYPES;
exports.STAGES = STAGES;
exports.STATUSES = STATUSES;
exports.INTERESTS = INTERESTS;

// 공고 — 임시 저장도 같은 검사(제목·직군·고용 형태는 필수)
exports.validateJob = (body = {}) => {
    const title = text(body.title);
    if (!title || title.length > 200) return { error: 'Invalid title' };
    const jobGroup = text(body.jobGroup);
    if (!JOB_GROUPS.includes(jobGroup)) return { error: 'Invalid jobGroup' };
    const employmentType = text(body.employmentType);
    if (!EMPLOYMENT_TYPES.includes(employmentType)) return { error: 'Invalid employmentType' };
    const career = text(body.career);
    if (career.length > 50) return { error: 'Invalid career' };
    const long = {};
    for (const k of ['duties', 'requirements', 'preferred', 'conditions']) {
        long[k] = text(body[k]);
        if (long[k].length > 10000) return { error: `Invalid ${k}` };
    }
    const periodType = body.periodType === 'deadline' ? 'deadline' : body.periodType === 'always' ? 'always' : null;
    if (!periodType) return { error: 'Invalid periodType' };
    const deadline = periodType === 'deadline' ? text(body.deadline) : '';
    if (periodType === 'deadline' && !validDate(deadline)) return { error: 'Invalid deadline' };
    const stages = Array.isArray(body.stages) ? body.stages.map(text).filter(Boolean) : [];
    if (stages.length > 10 || stages.some(s => s.length > 20 || s.includes(','))) return { error: 'Invalid stages' };
    const notifyEmail = text(body.notifyEmail);
    if (notifyEmail && (!EMAIL_RULE.test(notifyEmail) || notifyEmail.length > 150)) return { error: 'Invalid notifyEmail' };
    return {
        value: {
            title,
            jobGroup,
            career,
            employmentType,
            ...long,
            periodType,
            deadline: deadline || null,
            autoClose: flag(body.autoClose),
            stages,
            wantPortfolio: flag(body.wantPortfolio),
            wantIntro: flag(body.wantIntro),
            notifyEmail,
        },
    };
};

// 지원서 — 자기소개·포트폴리오 주소는 공고가 원할 때만 저장
exports.validateApplication = (body = {}, job) => {
    const name = text(body.name);
    if (!name || name.length > 50) return { error: 'Invalid name' };
    const email = text(body.email);
    if (!EMAIL_RULE.test(email) || email.length > 150) return { error: 'Invalid email' };
    const phone = text(body.phone);
    if (!PHONE_RULE.test(phone)) return { error: 'Invalid phone' };
    const careerNote = text(body.careerNote);
    if (careerNote.length > 200) return { error: 'Invalid careerNote' };
    const intro = job.want_intro ? text(body.intro) : '';
    if (intro.length > 5000) return { error: 'Invalid intro' };
    const portfolioUrl = job.want_portfolio ? text(body.portfolioUrl) : '';
    if (portfolioUrl && (portfolioUrl.length > 300 || !/^https?:\/\/[^\s]+$/i.test(portfolioUrl))) return { error: 'Invalid portfolioUrl' };
    if (body.agree !== '1' && body.agree !== true) return { error: 'Agreement required' };
    // 인재풀 동의(선택) — 불합격해도 1년 보관 후 맞는 자리에 연락. 인재풀 등록(공고 없음, job.pool)은 동의·관심 분야 필수
    const poolAgree = flag(body.poolAgree);
    let interest = null;
    if (job.pool) {
        interest = text(body.interest);
        if (!INTERESTS.includes(interest)) return { error: 'Invalid interest' };
        if (!poolAgree) return { error: 'Pool agreement required' };
    }
    return { value: { name, email, phone, careerNote, intro: intro || null, portfolioUrl: portfolioUrl || null, interest, poolAgree } };
};
