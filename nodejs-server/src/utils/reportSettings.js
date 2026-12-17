// 사이트 설정 › 무료 점검 · 리포트(시안 관리자PC_34-2) — hp_site_setting 'report', 60초 캐시, 없거나 못 읽으면 기본값
// 쓰는 곳: 리포트 신청 받기·발송 기한(reportController·reportModel), 리포트·메일 연락처·보내는 이름(send·publicView),
//          linkbe.kr 무료 점검 하루 횟수·같은 주소 결과 재사용(공개 /site → linkbe-web api/check)
// 시안의 'AI 질문 수'·'경쟁사 비교'는 AI 기능이 생길 때(사용자 검토 뒤) 추가
const pool = require('../config/dbPromise');

const CACHE_MS = 60 * 1000;
const SHOW_KEYS = ['name', 'title', 'email', 'tel', 'mobile']; // 이름·직함·이메일·업무 전화(대표 전화)·휴대폰
const DEFAULTS = {
    contactMode: 'company', // company 대표 연락처 | assignee 담당자 연락처
    show: { name: true, title: false, email: true, tel: true, mobile: false },
    email: '', // 비면 회사 정보의 이메일
    tel: '', // 비면 회사 정보의 전화
    senderName: '링크비 AI 최적화팀',
    requestOn: true,
    deadlineDays: 5,
    checkPerDay: 30, // IP당 하루 무료 점검 횟수
    checkCacheHours: 0, // 같은 주소 결과 재사용(0 = 매번 새로 점검)
};
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const TEL = /^[0-9+\-() ]{0,20}$/;
const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const text = v => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : null);

function validate(b = {}) {
    if (!['company', 'assignee'].includes(b.contactMode)) return { error: 'Invalid contactMode' };
    if (!b.show || typeof b.show !== 'object' || SHOW_KEYS.some(k => typeof b.show[k] !== 'boolean')) return { error: 'Invalid show' };
    const email = text(b.email);
    const tel = text(b.tel);
    const senderName = text(b.senderName);
    if (email === null || (email && (!EMAIL.test(email) || email.length > 100))) return { error: 'Invalid email' };
    if (tel === null || !TEL.test(tel)) return { error: 'Invalid tel' };
    if (!senderName || senderName.length > 40 || /[<>"\r\n]/.test(senderName)) return { error: 'Invalid senderName' };
    if (typeof b.requestOn !== 'boolean') return { error: 'Invalid requestOn' };
    if (!intIn(b.deadlineDays, 1, 30)) return { error: 'Invalid deadlineDays' };
    if (!intIn(b.checkPerDay, 1, 1000)) return { error: 'Invalid checkPerDay' };
    if (!intIn(b.checkCacheHours, 0, 168)) return { error: 'Invalid checkCacheHours' };
    return {
        value: {
            contactMode: b.contactMode,
            show: Object.fromEntries(SHOW_KEYS.map(k => [k, b.show[k]])),
            email,
            tel,
            senderName,
            requestOn: b.requestOn,
            deadlineDays: b.deadlineDays,
            checkPerDay: b.checkPerDay,
            checkCacheHours: b.checkCacheHours,
        },
    };
}

let cached = null;
let cachedAt = 0;
async function get() {
    if (cached && Date.now() - cachedAt < CACHE_MS) return cached;
    try {
        const [rows] = await pool.query("SELECT value FROM hp_site_setting WHERE skey = 'report'");
        const saved = rows[0] ? JSON.parse(rows[0].value) : {};
        cached = validate({ ...DEFAULTS, ...saved, show: { ...DEFAULTS.show, ...(saved.show ?? {}) } }).value ?? { ...DEFAULTS };
    } catch (e) {
        console.error('report settings:', e.message);
        cached = { ...DEFAULTS };
    }
    cachedAt = Date.now();
    return cached;
}
const clear = () => (cached = null);

// 리포트·메일에 넣을 연락처 — 담당자 모드면 담당자(보이게 고른 칸만, 업무 전화는 대표 전화), 담당자가 없으면 대표 연락처
// company: 사이트 설정 회사 정보({ name, email, tel }), person: { user_name, user_id(이메일), user_phone, position } | null
// → { label('문의 · 링크비' 머리), lines(표시할 값들), email(답장 받을 주소) }
function contactFor(s, company, person) {
    const email = s.email || company.email;
    const tel = s.tel || company.tel;
    if (s.contactMode !== 'assignee' || !person) return { label: company.name, lines: [email, tel].filter(Boolean), email };
    const who = [s.show.name && person.user_name, s.show.title && person.position].filter(Boolean).join(' ');
    const lines = [s.show.email && person.user_id, s.show.tel && tel, s.show.mobile && person.user_phone].filter(Boolean);
    return { label: who || company.name, lines, email: person.user_id || email };
}

module.exports = { DEFAULTS, SHOW_KEYS, validate, get, clear, contactFor };
