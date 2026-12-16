// 회원 공통 도구 점검 — node scripts/checkMemberUtils.js (DB·네트워크 사용 안 함)
const assert = require('assert');
const { hashPassword, verifyPassword } = require('../src/utils/memberPassword');
const { validateRegister, validateProfile, validateNewPassword, EMAIL_RULE } = require('../src/utils/memberValidation');
const rateLimit = require('../src/utils/rateLimit');

(async () => {
    // MySQL PASSWORD('password') 알려진 값
    const old = '*2470C0C06DEE42FD1618BB99005ADCA2EC9D1E19';
    assert.deepStrictEqual(await verifyPassword('password', old), { ok: true, needsRehash: true });
    assert.deepStrictEqual(await verifyPassword('wrong', old), { ok: false, needsRehash: false });
    assert.deepStrictEqual(await verifyPassword('password', '*' + old.slice(1).toLowerCase()), { ok: true, needsRehash: true }); // 소문자 hex 저장분
    const h = await hashPassword('abcd1234');
    assert.deepStrictEqual(await verifyPassword('abcd1234', h), { ok: true, needsRehash: false });
    assert.strictEqual((await verifyPassword('x', h)).ok, false);
    assert.strictEqual((await verifyPassword('x', null)).ok, false);
    assert.strictEqual((await verifyPassword('x', 'plain')).ok, false);

    // 12-16: 가입은 이메일이 아이디(아이디 칸 없음), 연락처 필수, 회사명 선택, 비밀번호 10자+ 영문·숫자·특수문자
    const ok = { password: 'abcd1234!@', name: ' 홍길동 ', email: ' A@B.CO ', phone: '010-1234-5678', company: ' 링크비 ', agree: '1' };
    assert.deepStrictEqual(validateRegister(ok).value, { password: 'abcd1234!@', name: '홍길동', email: 'a@b.co', phone: '010-1234-5678', company: '링크비' });
    assert.strictEqual(validateRegister({ ...ok, agree: true, company: '' }).value.company, null);
    const err = (patch, msg) => assert.deepStrictEqual(validateRegister({ ...ok, ...patch }), { error: msg });
    err({ password: 'abc123!' }, 'Invalid password'); // 10자 미만
    err({ password: 'abcdefghij1' }, 'Invalid password'); // 특수문자 없음
    err({ password: 'abcdefghij!' }, 'Invalid password'); // 숫자 없음
    err({ password: '1234567890!' }, 'Invalid password'); // 영문 없음
    err({ password: 'a1!'.repeat(25) }, 'Invalid password'); // 75바이트
    err({ name: '' }, 'Invalid name');
    err({ name: 'a'.repeat(31) }, 'Invalid name');
    err({ email: 'x@y' }, 'Invalid email');
    // 악센트·특수문자 이메일 거부(DB 정렬 규칙이 악센트를 무시해 다른 계정과 일치할 수 있음)
    for (const email of ['victim@exämple.com', 'a,b@x.co', 'a<b@x.co']) err({ email }, 'Invalid email');
    assert.ok(EMAIL_RULE.test('a.b+c_d%e-f@x-y.co.kr'));
    err({ phone: '' }, 'Invalid phone'); // 가입은 연락처 필수
    err({ phone: '12' }, 'Invalid phone');
    err({ company: 'a'.repeat(101) }, 'Invalid company');
    err({ agree: '' }, 'Agreement required');

    // 내 정보 수정은 연락처 비워도 됨(예전 회원)
    assert.deepStrictEqual(validateProfile({ name: ' 김 ', email: 'K@X.KR', phone: '02-123-4567' }).value, { name: '김', email: 'k@x.kr', phone: '02-123-4567', company: null });
    assert.strictEqual(validateProfile({ name: '김', email: 'k@x.kr', phone: '' }).value.phone, null);
    assert.strictEqual(validateProfile({ name: '', email: 'k@x.kr' }).error, 'Invalid name');
    assert.strictEqual(validateNewPassword('abcd1234!@'), null);
    assert.strictEqual(validateNewPassword('abcd1234'), 'Invalid password');

    // 경계 통과
    const pass = patch => assert.ok(validateRegister({ ...ok, ...patch }).value, JSON.stringify(patch));
    pass({ password: 'abcdefg1!x' }); // 정확히 10자
    pass({ password: 'a1!' + 'a'.repeat(69) }); // 72바이트
    pass({ name: 'a'.repeat(30) });
    pass({ phone: '1'.repeat(9) });
    pass({ phone: '1'.repeat(13) });
    pass({ company: 'a'.repeat(100) });
    assert.ok(validateRegister(null).error);
    assert.ok(validateProfile(null).error);

    rateLimit.reset();
    assert.strictEqual(rateLimit.hit('k', 2, 1000), true);
    assert.strictEqual(rateLimit.hit('k', 2, 1000), true);
    assert.strictEqual(rateLimit.hit('k', 2, 1000), false);
    assert.strictEqual(rateLimit.isBlocked('k', 2, 1000), true);
    rateLimit.clear('k');
    assert.strictEqual(rateLimit.isBlocked('k', 2, 1000), false);

    // 창 만료
    rateLimit.hit('w', 1, 5);
    assert.strictEqual(rateLimit.hit('w', 1, 5), false);
    await new Promise(r => setTimeout(r, 20));
    assert.strictEqual(rateLimit.hit('w', 1, 5), true);

    // 정리: 마지막 정리 후 60초 지났을 때만, 키별 창 기준(1시간보다 긴 창도 유지)
    rateLimit.reset();
    const realNow = Date.now;
    let now = realNow() + 10 * 60000; // 직전 실제 정리 시각보다 뒤
    Date.now = () => now;
    rateLimit.hit('short', 5, 1000);
    rateLimit.hit('long', 1, 2 * 3600000);
    now += 2000;
    rateLimit.hit('x', 5, 1000);
    assert.strictEqual(rateLimit.size(), 3, '60초 전에는 정리 안 함');
    now += 90 * 60000;
    rateLimit.hit('x', 5, 1000);
    assert.strictEqual(rateLimit.size(), 2, '만료된 short만 정리');
    assert.strictEqual(rateLimit.hit('long', 1, 2 * 3600000), false, '2시간 창은 90분 뒤에도 유지');
    Date.now = realNow;

    console.log('checkMemberUtils OK');
})().catch(e => { console.error(e); process.exit(1); });
