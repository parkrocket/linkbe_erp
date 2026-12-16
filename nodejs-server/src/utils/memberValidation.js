// 고객 회원 가입·정보 수정 검증 — 공개 양식이라 서버에서 최종 확인
// 12-16 개편(피그마 '2026-12-16 수정·추가'): 가입은 이메일이 로그인 아이디(아이디 칸 없음), 회사명(선택)·연락처(필수),
// 새 비밀번호는 10자 이상 + 영문·숫자·특수문자 모두. 예전 회원의 기존 비밀번호·아이디 로그인은 그대로 됨(로그인은 규칙 검사 안 함)
// ASCII만 — DB 정렬 규칙이 악센트를 무시해 비슷한 주소가 다른 계정과 일치할 수 있음
const EMAIL_RULE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const PHONE_RULE = /^[0-9-]{9,13}$/;

const text = v => (typeof v === 'string' ? v.trim() : '');

// 오류 문자열 또는 null (최대 72는 글자 수가 아니라 바이트 — bcrypt가 72바이트 뒤를 버림)
const validateNewPassword = pw =>
    typeof pw === 'string' && pw.length >= 10 && Buffer.byteLength(pw, 'utf8') <= 72 && /[A-Za-z]/.test(pw) && /[0-9]/.test(pw) && /[^A-Za-z0-9\s]/.test(pw) ? null : 'Invalid password';

// requirePhone: 가입은 연락처 필수, 내 정보 수정은 비워도 됨(예전 회원)
const validateProfile = (input, requirePhone = false) => {
    const body = input ?? {};
    const name = text(body.name);
    const email = text(body.email).toLowerCase();
    const phone = text(body.phone);
    const company = text(body.company);
    if (!name || name.length > 30) return { error: 'Invalid name' };
    if (!EMAIL_RULE.test(email) || email.length > 150) return { error: 'Invalid email' };
    if ((phone || requirePhone) && !PHONE_RULE.test(phone)) return { error: 'Invalid phone' };
    if (company.length > 100) return { error: 'Invalid company' };
    return { value: { name, email, phone: phone || null, company: company || null } };
};

const validateRegister = input => {
    const body = input ?? {};
    const pwError = validateNewPassword(body.password);
    if (pwError) return { error: pwError };
    const profile = validateProfile(body, true);
    if (profile.error) return profile;
    if (body.agree !== '1' && body.agree !== true) return { error: 'Agreement required' };
    return { value: { password: body.password, ...profile.value } };
};

module.exports = { validateRegister, validateProfile, validateNewPassword, EMAIL_RULE };
