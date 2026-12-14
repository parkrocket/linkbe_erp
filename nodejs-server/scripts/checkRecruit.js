// 채용 검증·모델·API 점검: node scripts/checkRecruit.js  (pool 가짜 — SQL·파라미터만, DB 접속 없음)
const assert = require('assert');
const pool = require('../src/config/dbPromise');

const calls = [];
let answer = async () => [[]];
const conn = {
    query: async (sql, params) => (calls.push({ sql, params, tx: true }), answer(sql, params)),
    beginTransaction: async () => calls.push({ sql: 'BEGIN' }),
    commit: async () => calls.push({ sql: 'COMMIT' }),
    rollback: async () => calls.push({ sql: 'ROLLBACK' }),
    release: () => {},
};
pool.query = async (sql, params) => (calls.push({ sql, params }), answer(sql, params));
pool.getConnection = async () => conn;

const { validateJob, validateApplication } = require('../src/utils/recruitValidation');
const Recruit = require('../src/models/recruitModel');
const sqlOf = re => calls.find(c => re.test(c.sql));

const JOB = { title: ' 프론트엔드 개발자 ', jobGroup: '개발', employmentType: '정규직', career: '경력 3년 이상', duties: 'a\r\nb', periodType: 'always', stages: ['서류', '실무 면접'], wantPortfolio: true, wantIntro: '1', autoClose: true };

(async () => {
    // ── 공고 검증 ──
    const v = validateJob(JOB).value;
    assert.strictEqual(v.title, '프론트엔드 개발자');
    assert.strictEqual(v.duties, 'a\nb', '줄바꿈 LF');
    assert.deepStrictEqual([v.periodType, v.deadline, v.wantIntro, v.stages.length], ['always', null, true, 2]);
    for (const [patch, error] of [
        [{ title: '' }, 'Invalid title'],
        [{ jobGroup: '영업' }, 'Invalid jobGroup'],
        [{ employmentType: 'x' }, 'Invalid employmentType'],
        [{ periodType: 'deadline', deadline: '' }, 'Invalid deadline'],
        [{ periodType: 'deadline', deadline: '2026-02-30' }, 'Invalid deadline'],
        [{ periodType: 'x' }, 'Invalid periodType'],
        [{ stages: ['a,b'] }, 'Invalid stages'],
        [{ notifyEmail: 'nope' }, 'Invalid notifyEmail'],
        [{ duties: 'a'.repeat(10001) }, 'Invalid duties'],
    ])
        assert.deepStrictEqual(validateJob({ ...JOB, ...patch }), { error }, error);
    assert.strictEqual(validateJob({ ...JOB, periodType: 'deadline', deadline: '2026-12-31' }).value.deadline, '2026-12-31');

    // ── 지원서 검증 ──
    const APP = { name: '김OO', email: 'a@b.kr', phone: '010-1234-5678', careerNote: '4년', intro: '안녕', portfolioUrl: 'https://p.kr', agree: '1' };
    assert.deepStrictEqual(validateApplication(APP, { want_intro: 1, want_portfolio: 1 }).value, { name: '김OO', email: 'a@b.kr', phone: '010-1234-5678', careerNote: '4년', intro: '안녕', portfolioUrl: 'https://p.kr' });
    // 공고가 원하지 않으면 자기소개·포트폴리오 주소는 저장 안 함
    assert.deepStrictEqual(validateApplication(APP, { want_intro: 0, want_portfolio: 0 }).value.intro, null);
    for (const [patch, error] of [
        [{ name: '' }, 'Invalid name'],
        [{ email: 'x' }, 'Invalid email'],
        [{ phone: '010' }, 'Invalid phone'],
        [{ portfolioUrl: 'javascript:alert(1)' }, 'Invalid portfolioUrl'],
        [{ agree: '' }, 'Agreement required'],
    ])
        assert.deepStrictEqual(validateApplication({ ...APP, ...patch }, { want_intro: 1, want_portfolio: 1 }), { error }, error);

    // ── 모델 ──
    // 공개 상세: 모집 중 + (상시 또는 마감일이 오늘 이후)
    calls.length = 0;
    answer = async () => [[{ id: 1 }]];
    await Recruit.publicJob(1, '2026-12-15');
    assert.ok(/status = 'open'/.test(calls[0].sql) && /period_type = 'always' OR deadline >= \?/.test(calls[0].sql));
    assert.deepStrictEqual(calls[0].params, [1, '2026-12-15']);

    // 지원 저장: 트랜잭션 안에서 지원자 + 파일(비공개)
    calls.length = 0;
    answer = async sql => (/INSERT INTO hp_applicant/.test(sql) ? [{ insertId: 30 }] : [{ insertId: 1 }]);
    const id = await Recruit.createApplicationWithFiles({ jobId: 5, name: 'n', email: 'e', phone: 'p', careerNote: '', intro: null, portfolioUrl: null, ip: '1.1.1.1' }, [
        { originalName: 'a.pdf', storedName: 'x.pdf', mime: 'application/pdf', size: 3 },
    ]);
    assert.strictEqual(id, 30);
    const fileInsert = calls.find(c => /INSERT INTO hp_file/.test(c.sql));
    assert.ok(fileInsert.tx && fileInsert.params.includes('applicant') && fileInsert.params.includes('private') && fileInsert.params.includes(30));
    assert.deepStrictEqual(calls.filter(c => /^(BEGIN|COMMIT)$/.test(c.sql)).map(c => c.sql), ['BEGIN', 'COMMIT']);

    // 공고 삭제: 지원자가 있으면 거절
    calls.length = 0;
    answer = async sql => (/COUNT\(\*\)/.test(sql) ? [[{ n: 2 }]] : [{ affectedRows: 1 }]);
    assert.strictEqual(await Recruit.deleteJob(5), 'has_applicants');
    assert.ok(!sqlOf(/DELETE FROM hp_job/), '삭제 안 함');

    // 단계 옮기기: 화면 단계(from)가 DB와 같을 때만
    calls.length = 0;
    answer = async () => [{ affectedRows: 0 }];
    assert.strictEqual(await Recruit.moveStage(3, 'review', 'interview'), false);
    assert.ok(/WHERE id = \? AND stage = \?/.test(calls[0].sql));

    // 자동 마감: 오늘(KST)보다 이전 마감일 + auto_close
    calls.length = 0;
    answer = async () => [{ affectedRows: 2 }];
    assert.strictEqual(await Recruit.closeExpired('2026-12-15'), 2);
    assert.ok(/status = 'open' AND period_type = 'deadline' AND auto_close = 1 AND deadline < \?/.test(calls[0].sql));

    console.log('checkRecruit: 모든 점검 통과');
})().catch(e => {
    console.error(e);
    process.exit(1);
});
