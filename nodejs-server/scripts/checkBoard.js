// 게시판 보강(12-16) 점검: node scripts/checkBoard.js  (DB 가짜)
// 공지 분류·예약·첨부·일괄·상단 고정, FAQ 메인 노출 5개, 안내 페이지 버전
const assert = require('assert');
const pool = require('../src/config/dbPromise');

const calls = [];
let state = {};
const answer = async (sql, params) => {
    calls.push({ sql, params });
    if (/FROM hp_post WHERE board = \? AND id = \?/.test(sql)) return [state.post ? [state.post] : []];
    if (/SELECT COUNT\(\*\) AS n FROM hp_faq WHERE show_on_main = 1/.test(sql)) return [[{ n: state.mainFaqs ?? 0 }]];
    if (/FROM hp_page WHERE slug = \? FOR UPDATE/.test(sql)) return [state.page ? [state.page] : []];
    if (/SELECT id FROM hp_post WHERE board = \? AND id IN/.test(sql)) return [(state.own ?? []).map(id => ({ id }))];
    if (/^INSERT INTO hp_post/.test(sql)) return [{ insertId: 50 }];
    if (/^UPDATE hp_post SET is_pinned/.test(sql)) return [{ affectedRows: state.pinned ?? 1 }];
    return [{ affectedRows: 2, insertId: 1 }];
};
pool.query = answer;
pool.getConnection = async () => ({ query: answer, beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {} });

const Homepage = require('../src/models/homepageModel');
const Admin = require('../src/models/adminModel');
Admin.findByUserId = async () => ({ mb_no: 3 });
const ctrl = require('../src/controllers/adminHomepageController');
const call = async (fn, req) => {
    const res = { code: 200 };
    res.status = c => ((res.code = c), res);
    res.json = b => ((res.body = b), res);
    await fn({ userCpId: 1, userId: 'a@x', params: {}, query: {}, body: {}, ...req }, res);
    return res;
};
const notice = { title: '오픈 안내', bodyHtml: '<p>x</p>' };

(async () => {
    // 공지 저장: 분류·예약(한국 시간)·검색 문구·첨부 붙이기
    calls.length = 0;
    let res = await call(ctrl.savePost, {
        params: { board: 'notice' },
        body: { ...notice, category: 'event', isPinned: true, showNew: false, publishAt: '2026-12-20T09:00', seoTitle: ' 검색 제목 ', fileIds: [4, 5, 4] },
    });
    assert.deepStrictEqual(res.body, { ok: true, id: 50 });
    const ins = calls.find(c => /^INSERT INTO hp_post/.test(c.sql)).params;
    assert.strictEqual(ins[4], 'event');
    assert.deepStrictEqual([ins[9], ins[10]], [1, 0], '상단 고정·NEW 끔');
    assert.strictEqual(ins[11].toISOString(), '2026-12-20T00:00:00.000Z', '예약 시각은 한국 시간');
    assert.deepStrictEqual([ins[12], ins[13]], ['검색 제목', null]);
    const attach = calls.find(c => /SET owner_type = 'post', owner_id = \?/.test(c.sql));
    assert.deepStrictEqual(attach.params, [50, [4, 5], 50], '첨부는 중복 없이, 주인 없는 공개 파일만');
    // 첨부를 안 보낸 저장(포트폴리오·예전 화면)은 첨부를 건드리지 않음
    calls.length = 0;
    await call(ctrl.savePost, { params: { board: 'portfolio' }, body: notice });
    assert.ok(!calls.some(c => /hp_file/.test(c.sql)));
    // 잘못된 값 400
    for (const bad of [{ category: 'party' }, { publishAt: '2026-13-01T09:00' }, { fileIds: Array.from({ length: 11 }, (_, i) => i + 1) }, { fileIds: ['x'] }, { seoDesc: 'x'.repeat(301) }]) {
        res = await call(ctrl.savePost, { params: { board: 'notice' }, body: { ...notice, ...bad } });
        assert.strictEqual(res.code, 400, JSON.stringify(bad).slice(0, 40));
    }

    // 상단 고정·일괄
    res = await call(ctrl.pinPost, { params: { board: 'notice', id: '7' }, body: { pinned: true } });
    assert.strictEqual(res.code, 200);
    state = { pinned: 0 };
    assert.strictEqual((await call(ctrl.pinPost, { params: { board: 'notice', id: '7' }, body: { pinned: true } })).code, 404);
    state = {};
    for (const body of [{ ids: [], action: 'show' }, { ids: [1], action: 'publish' }, { ids: ['a'], action: 'hide' }, { ids: Array.from({ length: 101 }, (_, i) => i + 1), action: 'hide' }]) {
        assert.strictEqual((await call(ctrl.bulkPosts, { params: { board: 'notice' }, body })).code, 400, JSON.stringify(body).slice(0, 40));
    }
    calls.length = 0;
    state = { own: [1] };
    res = await call(ctrl.bulkPosts, { params: { board: 'notice' }, body: { ids: [1, 2], action: 'delete' } });
    assert.ok(calls.some(c => /DELETE FROM hp_post WHERE board = \? AND id IN/.test(c.sql) && c.params[1].join() === '1'), '같은 게시판 글만 삭제');
    calls.length = 0;
    await call(ctrl.bulkPosts, { params: { board: 'notice' }, body: { ids: [1, 2], action: 'hide' } });
    assert.deepStrictEqual(calls[0].params, [0, 'notice', [1, 2]]);

    // FAQ 메인 노출 최대 5개 — 이미 5개면 409, 끄는 저장은 괜찮음
    state = { mainFaqs: 5 };
    res = await call(ctrl.saveFaq, { params: { id: '3' }, body: { question: 'Q', answerHtml: '<p>A</p>', showOnMain: true } });
    assert.deepStrictEqual([res.code, res.body.error], [409, 'Main limit']);
    res = await call(ctrl.saveFaq, { params: { id: '3' }, body: { question: 'Q', answerHtml: '<p>A</p>', showOnMain: false, category: '결제' } });
    assert.strictEqual(res.code, 200);
    state = { mainFaqs: 4 };
    calls.length = 0;
    res = await call(ctrl.saveFaq, { body: { question: 'Q', answerHtml: '<p>A</p>', showOnMain: true, category: '제작' } });
    assert.ok(calls.some(c => /^INSERT INTO hp_faq/.test(c.sql) && c.params[3] === '제작' && c.params[4] === 1));

    // 안내 페이지: 저장하면 지금 본문을 버전 기록으로 옮기고 버전 +1, 시행일 검사
    state = { page: { title: '옛 제목', body_html: '<p>old</p>', effective_date: '2026-11-05', version: 3, updated_by: 2, updated_at: 'T' } };
    calls.length = 0;
    res = await call(ctrl.savePage, { params: { slug: 'privacy' }, body: { title: '개인정보처리방침', bodyHtml: '<p>new</p>', effectiveDate: '2026-12-20' } });
    assert.strictEqual(res.code, 200);
    const saved = calls.find(c => /^INSERT INTO hp_page_version/.test(c.sql));
    assert.deepStrictEqual(saved.params, ['privacy', 3, '옛 제목', '<p>old</p>', '2026-11-05', 2, 'T']);
    const upd = calls.find(c => /^UPDATE hp_page SET/.test(c.sql));
    assert.ok(/version = version \+ 1/.test(upd.sql) && upd.params[2] === '2026-12-20');
    res = await call(ctrl.savePage, { params: { slug: 'privacy' }, body: { title: 't', bodyHtml: '', effectiveDate: '2026-02-30' } });
    assert.strictEqual(res.code, 400);
    // 새 페이지는 버전 1, 기록 없음
    state = {};
    calls.length = 0;
    await Homepage.savePage('refund', '환불', '<p>x</p>', 3, null);
    assert.ok(!calls.some(c => /hp_page_version/.test(c.sql)) && calls.some(c => /^INSERT INTO hp_page \(/.test(c.sql)));

    // 문의 담당자(시안 15): 같은 회사 승인 직원만, null은 해제, 없는 문의 404
    Homepage.findInquiry = async id => (id === 5 ? { id: 5, name: '홍', company: '(주)가', assignee: null } : undefined);
    Homepage.listAssignees = async () => [{ mb_no: 3, user_name: '나' }, { mb_no: 4, user_name: '다' }];
    const assigned = [];
    Homepage.setAssignee = async (id, mbNo) => assigned.push([id, mbNo]);
    assert.strictEqual((await call(ctrl.assignInquiry, { params: { id: '5' }, body: { mbNo: 4 } })).code, 200);
    assert.strictEqual((await call(ctrl.assignInquiry, { params: { id: '5' }, body: { mbNo: null } })).code, 200);
    assert.strictEqual((await call(ctrl.assignInquiry, { params: { id: '5' }, body: { mbNo: 99 } })).code, 400, '다른 회사·없는 직원');
    assert.strictEqual((await call(ctrl.assignInquiry, { params: { id: '5' }, body: { mbNo: 'x' } })).code, 400);
    assert.strictEqual((await call(ctrl.assignInquiry, { params: { id: '6' }, body: { mbNo: 4 } })).code, 404);
    assert.deepStrictEqual(assigned, [
        [5, 4],
        [5, null],
    ]);
    // 목록 거르기: 미배정·기간
    calls.length = 0;
    await Homepage.listInquiries({ assignee: 'none', days: 30 }).catch(() => {}); // 가짜 DB라 건수 조회는 실패 — 첫 쿼리만 봄
    assert.ok(/i.assignee IS NULL AND i.created_at >= NOW\(\) - INTERVAL \? DAY/.test(calls[0].sql) && calls[0].params[0] === 30);

    // 문의 답변(시안 15-1): 메일 먼저 → 보낸 뒤에만 기록, 실패 502·기록 없음, 신규는 처리 중으로, '완료로' 체크면 완료, 메모는 메일 없음
    const mailer = require('../src/utils/mailer');
    const sent = [];
    let mailFails = false;
    mailer.sendMail = async m => {
        if (mailFails) throw Object.assign(new Error('x'), { code: 'EAUTH' });
        sent.push(m);
    };
    const msgs = [];
    const statuses = [];
    Homepage.addMessage = async (id, m, by) => msgs.push([id, m.kind, m.mailedTo, by]);
    Homepage.updateInquiry = async (id, { status }) => statuses.push(status);
    Homepage.findInquiry = async id => (id === 5 ? { id: 5, name: '홍길동', email: 'h@x.kr', status: 'new', body: '배너 교체', created_at: '2026-12-01T01:00:00Z' } : id === 6 ? { id: 6, name: '이', email: '', status: 'new', body: 'b', created_at: '2026-12-01' } : undefined);
    res = await call(ctrl.addInquiryMessage, { params: { id: '5' }, body: { kind: 'reply', body: ' 교체했어요 ' } });
    assert.deepStrictEqual(res.body, { ok: true, status: 'in_progress' });
    assert.strictEqual(sent[0].to, 'h@x.kr');
    assert.ok(sent[0].text.includes('교체했어요') && sent[0].text.includes('배너 교체'), '답변 + 원래 문의');
    assert.deepStrictEqual(msgs[0], [5, 'reply', 'h@x.kr', 3]);
    res = await call(ctrl.addInquiryMessage, { params: { id: '5' }, body: { kind: 'reply', body: '완료', markDone: true } });
    assert.strictEqual(res.body.status, 'done');
    mailFails = true;
    res = await call(ctrl.addInquiryMessage, { params: { id: '5' }, body: { kind: 'reply', body: '다시' } });
    assert.deepStrictEqual([res.code, res.body.error, msgs.length], [502, 'Mail failed', 2], '못 보내면 기록 안 함');
    res = await call(ctrl.addInquiryMessage, { params: { id: '5' }, body: { kind: 'memo', body: '내부' } });
    assert.deepStrictEqual([res.code, msgs[2][1], msgs[2][2]], [200, 'memo', null], '메모는 메일 없이');
    assert.strictEqual((await call(ctrl.addInquiryMessage, { params: { id: '6' }, body: { kind: 'reply', body: 'x' } })).body.error, 'No email');
    assert.strictEqual((await call(ctrl.addInquiryMessage, { params: { id: '5' }, body: { kind: 'reply', body: '   ' } })).code, 400);
    assert.strictEqual((await call(ctrl.addInquiryMessage, { params: { id: '5' }, body: { kind: 'sms', body: 'x' } })).code, 400);
    assert.deepStrictEqual(statuses, ['in_progress', 'done']);

    // 빠른 상담(quick, 새 linkbe.kr 12-16): 이메일 선택·분류 없음, 쓰면 형식 검사
    const { validateInquiry } = require('../src/utils/inquiryValidation');
    const quick = { name: '홍', phone: '010-1234-5678', company: '링크비', body: '[프로젝트 유형] 리뉴얼', agree: true };
    assert.deepStrictEqual([validateInquiry(quick, 'quick').value.email, validateInquiry(quick, 'quick').value.category], ['', null]);
    assert.strictEqual(validateInquiry({ ...quick, email: 'x' }, 'quick').error, 'Invalid email');
    // 개선안 리포트(report): 메일로 보내므로 이메일 필수
    assert.strictEqual(validateInquiry(quick, 'report').error, 'Invalid email');
    assert.strictEqual(validateInquiry({ ...quick, email: 'a@b.kr' }, 'report').value.kind, 'report');

    console.log('checkBoard: 모든 점검 통과');
    process.exit(0);
})().catch(e => {
    console.error(e);
    process.exit(1);
});
