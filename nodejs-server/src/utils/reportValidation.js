// 개선안 리포트 검증 — 공개 신청(linkbe.kr) · 관리 화면 초안 저장. 화면 검사와 같은 규칙 + 서버 최종 확인
const { sanitizeCheck } = require('./inquiryValidation');

const EMAIL_RULE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RULE = /^[0-9-]{9,13}$/;
const text = v => (typeof v === 'string' ? v.trim() : '');

// 진단할 사이트 — 'example.co.kr' · 'https://example.co.kr/…' 모두 받음 → { siteUrl, host }
function site(raw) {
    const s = text(raw);
    if (!s || s.length > 300) return null;
    try {
        const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
        if (!/^https?:$/.test(u.protocol) || u.username || u.password || !u.hostname.includes('.')) return null;
        return { siteUrl: u.href.slice(0, 300), host: u.hostname.toLowerCase().slice(0, 100) };
    } catch {
        return null;
    }
}

exports.validateReportRequest = (body = {}) => {
    const where = site(body.site);
    if (!where) return { error: 'Invalid site' };
    const name = text(body.name);
    const phone = text(body.phone);
    const email = text(body.email);
    if (!name || name.length > 30) return { error: 'Invalid name' };
    if (!PHONE_RULE.test(phone)) return { error: 'Invalid phone' };
    if (!EMAIL_RULE.test(email) || email.length > 150) return { error: 'Invalid email' };
    if (body.agree !== '1' && body.agree !== true) return { error: 'Agreement required' };
    // 무료 점검 결과(선택) — 있으면 문의와 같은 규칙으로 정리, 깨져 있으면 없는 것으로(신청은 받음)
    const check = body.check ? sanitizeCheck(body.check) : null;
    return { value: { ...where, name, phone, email, marketing: body.marketing === '1' || body.marketing === true, check: check && check.host === where.host ? check : null } };
};

// 관리 화면 초안(항목별 수정안·코드·문안) — 직원이 고친 값. 정해진 칸·길이만 남김(고객 보기 화면에서도 글자로만 표시)
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const PRIORITIES = ['긴급', '권장', '선택'];
const MAX_DRAFT = 200 * 1024;
exports.sanitizeDraft = raw => {
    if (!raw || typeof raw !== 'object' || JSON.stringify(raw).length > MAX_DRAFT) return null;
    const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
    const potential = Number.isInteger(raw.potential) && raw.potential >= 0 && raw.potential <= 100 ? raw.potential : null;
    return {
        potential,
        items: list(raw.items, 60).map(i => ({
            priority: PRIORITIES.includes(i?.priority) ? i.priority : '권장',
            page: str(i?.page, 100) || '전체',
            label: str(i?.label, 100),
            now: str(i?.now, 300),
            fix: str(i?.fix, 300),
            difficulty: str(i?.difficulty, 20),
            owner: str(i?.owner, 40),
            effect: str(i?.effect, 30),
        })),
        code: {
            jsonld: str(raw.code?.jsonld, 20000),
            faq: str(raw.code?.faq, 20000),
            robots: str(raw.code?.robots, 5000),
            llms: str(raw.code?.llms, 20000),
        },
        copy: list(raw.copy, 12).map(c => ({ label: str(c?.label, 60), now: str(c?.now, 500), next: str(c?.next, 500) })),
        // PDF 2쪽 '한 장 요약' 세 칸(자동 초안 → 담당자가 다듬음) · 부록 채점 기준(진단 때 점검 규칙 배점으로 채움)
        summary: { good: str(raw.summary?.good, 500), leak: str(raw.summary?.leak, 500), risk: str(raw.summary?.risk, 500) },
        scoring: { seo: str(raw.scoring?.seo, 400), aeo: str(raw.scoring?.aeo, 400), geo: str(raw.scoring?.geo, 400), entity: str(raw.scoring?.entity, 400) },
    };
};
