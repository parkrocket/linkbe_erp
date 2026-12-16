// 홈페이지 1:1 문의·견적 요청 검증 — 공개 양식이라 서버에서 최종 확인 (화면 검사와 같은 규칙)
// quick: 새 linkbe.kr '온라인 빠른 상담'(12-16) — 이메일 선택, 프로젝트 유형·예산은 화면이 본문 앞에 적어 보냄
// report: 새 linkbe.kr 무료 점검 '개선안 리포트 받기'(12-16) — 리포트를 메일로 보내므로 이메일 필수, 회사명 칸에 점검한 사이트
// check: 무료 점검 결과 화면에서 낸 상담(12-16, 시안 15-3) — quick과 같은 칸 + 점검 결과 요약(check, 아래 sanitizeCheck)
const KINDS = ['qna', 'estimate', 'quick', 'report', 'check'];
const CATEGORIES = ['homepage', 'design', 'blog']; // 현재 견적 양식의 제작 분류(홈페이지·디자인·블로그 디자인)
const CONTACT_METHODS = ['email', 'phone'];
const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RULE = /^[0-9-]{9,13}$/;
const MAX_CHECK_JSON = 16 * 1024;

const text = v => (typeof v === 'string' ? v.trim() : '');

exports.KINDS = KINDS;
exports.CATEGORIES = CATEGORIES;

// 점검 결과 요약 — 브라우저가 보낸 값이라 정해진 칸·형식·길이만 남김(관리 화면에 글자로만 표시, HTML로 해석하지 않음)
// 잘못된 값이면 null → check 문의는 거절
const str = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);
const STATUSES = ['good', 'warn', 'bad'];
exports.sanitizeCheck = raw => {
    if (typeof raw !== 'string' || raw.length > MAX_CHECK_JSON) return null;
    let c;
    try {
        c = JSON.parse(raw);
    } catch {
        return null;
    }
    if (!c || typeof c !== 'object') return null;
    const url = str(c.url, 300);
    const host = str(c.host, 100);
    const total = int(c.total, 0, 100);
    const grade = ['A', 'B', 'C', 'D', 'F'].includes(c.grade) ? c.grade : null;
    if (!url || !/^https?:\/\//i.test(url) || !host || total === null || !grade) return null;
    const axis = ['seo', 'aeo', 'geo', 'entity', 'speed'];
    const scores = {};
    for (const k of axis) scores[k] = int(c.scores?.[k], 0, 100);
    const counts = {};
    for (const k of STATUSES) counts[k] = int(c.counts?.[k], 0, 200) ?? 0;
    const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
    return {
        url,
        host,
        total,
        grade,
        scores,
        counts,
        blocking: int(c.blocking, 0, 999) ?? 0,
        via: str(c.via, 30),
        checkedAt: str(c.checkedAt, 30),
        top: list(c.top, 10).map(t => str(t, 80)).filter(Boolean),
        bots: list(c.bots, 20)
            .map(b => ({ name: str(b?.name, 40), company: str(b?.company, 40), allowed: b?.allowed === true, scored: b?.scored === true }))
            .filter(b => b.name && b.company),
        items: list(c.items, 80)
            .map(i => ({ label: str(i?.label, 80), status: STATUSES.includes(i?.status) ? i.status : null }))
            .filter(i => i.label && i.status),
    };
};

exports.validateInquiry = (body = {}, kind) => {
    const name = text(body.name);
    const phone = text(body.phone);
    const company = text(body.company);
    const email = text(body.email);
    // 브라우저는 줄바꿈을 CRLF로 보냄 → LF로 맞춰 화면 검사(5000자)와 같은 기준으로 셈
    const content = text(body.body).replace(/\r\n?/g, '\n');
    if (!name || name.length > 30) return { error: 'Invalid name' };
    if (!PHONE_RULE.test(phone)) return { error: 'Invalid phone' };
    if (!company || company.length > 100) return { error: 'Invalid company' };
    // 1:1 문의는 이메일 필수, 견적 요청은 선택(쓰면 형식 검사)
    if ((kind === 'qna' || kind === 'report' || email) && (!EMAIL_RULE.test(email) || email.length > 150)) return { error: 'Invalid email' };
    if (!content || content.length > 5000) return { error: 'Invalid body' };
    if (body.agree !== '1' && body.agree !== true) return { error: 'Agreement required' };

    let category = null;
    let contactMethod = null;
    if (kind === 'estimate') {
        category = text(body.category);
        if (!CATEGORIES.includes(category)) return { error: 'Invalid category' };
        contactMethod = text(body.contactMethod) || null;
        if (contactMethod && !CONTACT_METHODS.includes(contactMethod)) return { error: 'Invalid contact method' };
    }
    let check = null;
    if (kind === 'check') {
        check = exports.sanitizeCheck(body.check);
        if (!check) return { error: 'Invalid check' };
    }
    return { value: { kind, name, phone, company, email, category, contactMethod, body: content, check } };
};
