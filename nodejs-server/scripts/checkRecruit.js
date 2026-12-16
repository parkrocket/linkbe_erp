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
    assert.deepStrictEqual(validateApplication(APP, { want_intro: 1, want_portfolio: 1 }).value, { name: '김OO', email: 'a@b.kr', phone: '010-1234-5678', careerNote: '4년', intro: '안녕', portfolioUrl: 'https://p.kr', interest: null, poolAgree: false });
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

    // ── 공개 API ──
    const uploads = require('../src/utils/uploads');
    const saved = [];
    const removed = [];
    uploads.saveUpload = (f, vis) => (saved.push(vis), { originalName: f.originalname, storedName: `s-${saved.length}.pdf`, mime: 'application/pdf', size: f.size });
    uploads.removeUpload = name => removed.push(name);
    const slack = require('../src/utils/slack');
    const slackSent = [];
    slack.sendSlackMessage = async (ch, text) => slackSent.push([ch, text]);
    const pub = require('../src/controllers/publicRecruitController');
    const call = async (fn, req) => {
        const res = { code: 200, headers: {} };
        res.status = c => ((res.code = c), res);
        res.json = b => ((res.body = b), res);
        res.set = (k, v) => ((res.headers[k] = v), res);
        await fn({ params: {}, query: {}, body: {}, files: {}, ip: '9.9.9.9', ...req }, res);
        return res;
    };
    const PDF = { originalname: 'cv.pdf', size: 100, buffer: Buffer.from('%PDF-1.4 test') };
    const JOBROW = { id: 7, title: '프론트엔드', job_group: '개발', career: '3년', employment_type: '정규직', period_type: 'always', deadline: null, duties: 'd', requirements: '', preferred: '', conditions: '', stages: '서류,면접', want_portfolio: 1, want_intro: 1, notify_email: 'x@y.kr', status: 'open', sort_order: 0, published_at: null, updated_at: 'u', auto_close: 1 };
    const body = { ...APP, website: '', startedAt: String(Date.now() - 10000) };

    // 목록·상세: 화면용 칸만(알림 메일·상태 등 관리 칸 없음)
    answer = async () => [[JOBROW]];
    let res = await call(pub.listJobs, {});
    assert.deepStrictEqual(Object.keys(res.body.jobs[0]), ['id', 'title', 'jobGroup', 'career', 'employmentType', 'periodType', 'deadline']);
    res = await call(pub.getJob, { params: { id: '7' } });
    assert.deepStrictEqual(res.body.job.stages, ['서류', '면접']);
    assert.ok(!('notifyEmail' in res.body.job) && !('status' in res.body.job));
    answer = async () => [[]];
    assert.strictEqual((await call(pub.getJob, { params: { id: '7' } })).code, 404, '모집 중 아님 → 404');

    // 지원: 모집 중 아닌 공고 → 404, 파일 저장 안 함
    saved.length = 0;
    answer = async () => [[]];
    res = await call(pub.apply, { params: { id: '7' }, body, files: { resume: [PDF] } });
    assert.deepStrictEqual([res.code, saved.length], [404, 0]);

    // 스팸(숨김 칸·너무 빠름) → 저장 없이 성공 응답
    answer = async sql => (/FROM hp_job/.test(sql) ? [[JOBROW]] : /COUNT\(\*\)/.test(sql) ? [[{ n: 0 }]] : [{ insertId: 40 }]);
    for (const b of [{ ...body, website: 'x' }, { ...body, startedAt: String(Date.now()) }]) {
        saved.length = 0;
        res = await call(pub.apply, { params: { id: '7' }, body: b, files: { resume: [PDF] } });
        assert.deepStrictEqual([res.body, saved.length], [{ ok: true }, 0]);
    }
    // 이력서 없음 → 400, 잘못된 파일 → 400
    assert.deepStrictEqual((await call(pub.apply, { params: { id: '7' }, body, files: {} })).body, { error: 'Resume required' });
    assert.deepStrictEqual((await call(pub.apply, { params: { id: '7' }, body, files: { resume: [{ ...PDF, originalname: 'a.exe' }] } })).body, { error: 'Invalid file' });

    // 정상 지원: 비공개 저장, Slack(연락처 없음) + 웹 알림(채용)
    saved.length = 0;
    slackSent.length = 0;
    calls.length = 0;
    res = await call(pub.apply, { params: { id: '7' }, body, files: { resume: [PDF], files: [PDF] } });
    assert.deepStrictEqual([res.body, saved], [{ ok: true }, ['private', 'private']]);
    assert.ok(slackSent[0][1].includes('프론트엔드') && !slackSent[0][1].includes('010-1234-5678') && !slackSent[0][1].includes('a@b.kr'));
    const noti = calls.find(c => /INSERT IGNORE INTO lk_notification/.test(c.sql));
    assert.ok(noti && noti.params.filter(p => p === 'recruit').length === 2); // 받는 쪽(채용 메뉴)·분류 모두 recruit

    // DB 저장 실패 → 써 둔 파일 지움
    removed.length = 0;
    answer = async sql => (/FROM hp_job/.test(sql) ? [[JOBROW]] : /COUNT\(\*\)/.test(sql) ? [[{ n: 0 }]] : Promise.reject(new Error('db down')));
    const origErr = console.error;
    console.error = () => {};
    res = await call(pub.apply, { params: { id: '7' }, body, files: { resume: [PDF] } });
    console.error = origErr;
    assert.deepStrictEqual([res.code, removed.length], [500, 1]);

    // 인재풀 등록: 관심 분야·인재풀 동의 필수, 공고 없이(job_id NULL) 저장, 알림 주소는 ?job=pool
    answer = async sql => (/COUNT\(\*\)/.test(sql) ? [[{ n: 0 }]] : [{ insertId: 41 }]);
    assert.deepStrictEqual((await call(pub.talentPool, { body, files: { resume: [PDF] } })).body, { error: 'Invalid interest' });
    assert.deepStrictEqual((await call(pub.talentPool, { body: { ...body, interest: '개발' }, files: { resume: [PDF] } })).body, { error: 'Pool agreement required' });
    calls.length = 0;
    slackSent.length = 0;
    res = await call(pub.talentPool, { body: { ...body, interest: '개발', poolAgree: '1' }, files: { resume: [PDF] } });
    assert.deepStrictEqual(res.body, { ok: true });
    const poolInsert = calls.find(c => /INSERT INTO hp_applicant/.test(c.sql));
    assert.deepStrictEqual([poolInsert.params[0], poolInsert.params[1], poolInsert.params[8]], [null, '개발', 1]);
    assert.ok(slackSent[0][1].includes('인재풀 등록(개발)') && slackSent[0][1].includes('job=pool'));
    // 일반 지원의 인재풀 동의는 선택(없으면 0)
    answer = async sql => (/FROM hp_job/.test(sql) ? [[JOBROW]] : /COUNT\(\*\)/.test(sql) ? [[{ n: 0 }]] : [{ insertId: 42 }]);
    calls.length = 0;
    await call(pub.apply, { params: { id: '7' }, body, files: { resume: [PDF] } });
    assert.deepStrictEqual(calls.find(c => /INSERT INTO hp_applicant/.test(c.sql)).params.slice(0, 2), [7, null]);

    // ── 관리 API ──
    const adm = require('../src/controllers/adminRecruitController');
    // 인재풀 지원자 목록: job_id IS NULL, 매개변수 없음
    calls.length = 0;
    answer = async () => [[]];
    assert.strictEqual((await call(adm.listApplicants, { params: { id: 'pool' } })).code, 200);
    assert.ok(/a\.job_id IS NULL/.test(calls[0].sql) && calls[0].params.length === 0);
    assert.strictEqual((await call(adm.listApplicants, { params: { id: 'x' } })).code, 404);
    // 목록: 상태별 건수, 칸 이름
    answer = async () => [[{ ...JOBROW, applicant_count: 6, review_count: 2 }, { ...JOBROW, id: 8, status: 'draft', applicant_count: 0, review_count: 0 }]];
    res = await call(adm.listJobs, {});
    assert.deepStrictEqual(res.body.counts, { all: 2, open: 1, closed: 0, draft: 1 });
    assert.deepStrictEqual([res.body.jobs[0].applicantCount, res.body.jobs[0].reviewCount, res.body.jobs[0].stages], [6, 2, ['서류', '면접']]);
    assert.strictEqual(res.headers['Cache-Control'], 'no-store');

    // 저장: 검증 실패 400, 새 공고·게시
    assert.deepStrictEqual((await call(adm.saveJob, { body: { ...JOB, title: '' } })).body, { error: 'Invalid title' });
    calls.length = 0;
    answer = async sql => (/MIN\(sort_order\)/.test(sql) ? [[{ top: -1 }]] : [{ insertId: 11, affectedRows: 1 }]);
    res = await call(adm.saveJob, { body: { ...JOB, publish: true } });
    assert.deepStrictEqual(res.body, { id: 11 });
    assert.ok(calls.find(c => /INSERT INTO hp_job/.test(c.sql)).params.includes('open'));

    // 상태 바꾸기: 잘못된 값 400
    assert.strictEqual((await call(adm.setStatus, { body: { ids: [1], status: 'x' } })).code, 400);
    assert.strictEqual((await call(adm.setStatus, { body: { ids: [], status: 'closed' } })).code, 400);
    assert.strictEqual((await call(adm.setStatus, { body: { ids: ['a'], status: 'closed' } })).code, 400);

    // 공고 삭제: 지원자 있으면 409
    answer = async sql => (/COUNT\(\*\)/.test(sql) ? [[{ n: 3 }]] : [{ affectedRows: 1 }]);
    assert.deepStrictEqual((await call(adm.deleteJob, { params: { id: '5' } })).body, { error: 'Has applicants' });

    // 단계: 잘못된 값 400, 화면과 DB가 다르면 409
    assert.strictEqual((await call(adm.moveStage, { params: { id: '3' }, body: { from: 'review', to: 'x' } })).code, 400);
    answer = async () => [{ affectedRows: 0 }];
    assert.deepStrictEqual((await call(adm.moveStage, { params: { id: '3' }, body: { from: 'review', to: 'interview' } })).body, { error: 'Stage changed' });
    // 안내 메일(12-16): 단계를 옮긴 뒤 보냄, 실패해도 단계는 그대로(mailed:false), 보내면 관리 메모에 한 줄. 서류 검토로는 메일 없음
    const mailer = require('../src/utils/mailer');
    const mails = [];
    let failMail = false;
    mailer.sendMail = async m => {
        if (failMail) throw new Error('x');
        mails.push(m);
    };
    answer = async sql =>
        /FROM hp_applicant WHERE id/.test(sql) ? [[{ id: 3, job_id: 5, name: '가', email: 'a@x.kr', admin_memo: '메모', stage: 'interview' }]] : /FROM hp_job WHERE id/.test(sql) ? [[{ id: 5, title: '디자이너' }]] : /FROM hp_file/.test(sql) ? [[]] : [{ affectedRows: 1 }];
    calls.length = 0;
    res = await call(adm.moveStage, { params: { id: '3' }, body: { from: 'review', to: 'fail', mailText: '아쉽지만…' } });
    assert.deepStrictEqual([res.body, mails[0].to, mails[0].subject], [{ ok: true, mailed: true }, 'a@x.kr', '[링크비] 디자이너 전형 결과 안내']);
    assert.ok(calls.some(c => /UPDATE hp_applicant SET admin_memo/.test(c.sql) && /^메모\n\[\d\d\/\d\d\] 전형 결과 안내 메일 보냄$/.test(c.params[0])), '메모 한 줄');
    failMail = true;
    assert.deepStrictEqual((await call(adm.moveStage, { params: { id: '3' }, body: { from: 'review', to: 'pass', mailText: '축하' } })).body, { ok: true, mailed: false });
    assert.deepStrictEqual((await call(adm.moveStage, { params: { id: '3' }, body: { from: 'interview', to: 'review', mailText: 'x' } })).body, { error: 'Invalid mail' });
    assert.deepStrictEqual((await call(adm.moveStage, { params: { id: '3' }, body: { from: 'review', to: 'pass' } })).body, { ok: true, mailed: null });

    // 서류 내려받기: 다른 지원자의 파일 id → 404
    const Homepage = require('../src/models/homepageModel');
    Homepage.findFile = async () => ({ id: 2, owner_type: 'applicant', owner_id: 99, visibility: 'private', original_name: 'a.pdf', stored_name: 'x.pdf' });
    assert.strictEqual((await call(adm.downloadFile, { params: { id: '3', fileId: '2' } })).code, 404);
    Homepage.findFile = async () => ({ id: 2, owner_type: 'inquiry', owner_id: 3, visibility: 'private', original_name: 'a.pdf', stored_name: 'x.pdf' });
    assert.strictEqual((await call(adm.downloadFile, { params: { id: '3', fileId: '2' } })).code, 404, '문의 파일은 안 됨');

    // 지원자 삭제: 파일도 지움
    removed.length = 0;
    answer = async sql => (/SELECT stored_name/.test(sql) ? [[{ stored_name: 'r1.pdf' }, { stored_name: 'r2.pdf' }]] : [{ affectedRows: 1 }]);
    res = await call(adm.deleteApplicant, { params: { id: '3' } });
    assert.deepStrictEqual([res.body, removed], [{ ok: true }, ['r1.pdf', 'r2.pdf']]);

    // 자동 마감 크론
    const cron = require('../src/controllers/recruitCron');
    calls.length = 0;
    answer = async () => [{ affectedRows: 1 }];
    await cron.closeExpiredJobs('2026-12-15');
    assert.deepStrictEqual(calls[0].params, ['2026-12-15']);

    console.log('checkRecruit: 모든 점검 통과');
})().catch(e => {
    console.error(e);
    process.exit(1);
});
