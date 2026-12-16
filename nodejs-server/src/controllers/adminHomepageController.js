const path = require('path');
const Homepage = require('../models/homepageModel');
const Admin = require('../models/adminModel');
const { sanitizeHtml } = require('../utils/sanitizeHtml');
const { uploadDir, isStoredName, publicFileUrl, sniffAllowed, saveUpload, extOf, IMAGE_EXTS, ATTACHMENT_EXTS } = require('../utils/uploads');
const { isDateIn } = require('../utils/profileValidation');
const { notify } = require('../utils/notify'); // 웹 알림(실패해도 throw 없음)
const mailer = require('../utils/mailer'); // 호출 시점 참조(점검 스크립트에서 가짜 교체)

// 홈페이지 관리자 API — requireAuth 뒤, 메뉴 권한은 routes/adminHomepage.js(게시판·팝업·문의)
// 저장하는 HTML은 항상 정제, 대표·팝업 이미지는 공개 파일만, 문의 첨부는 그 문의의 파일만 내려받기

const BOARDS = ['notice', 'portfolio'];
const STATUSES = ['new', 'in_progress', 'done'];
const MAX_HTML = 500 * 1024;
const MAX_IMAGE = 5 * 1024 * 1024;

const fail = (res, code, error) => res.status(code).json({ error });
const positiveInt = v => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : null;
};
const intIn = (v, min, max, fallback) => {
    if (v === undefined || v === null || v === '') return fallback;
    const n = Number(v);
    return Number.isInteger(n) && n >= min && n <= max ? n : NaN;
};
const flag = (v, fallback) => (v === undefined ? fallback : v === true || v === 1 || v === '1' ? 1 : 0);
const text = (v, max) => {
    const s = typeof v === 'string' ? v.trim() : '';
    return s.length <= max ? s : null;
};
const optionalUrl = v => {
    const s = typeof v === 'string' ? v.trim() : '';
    if (!s) return null;
    return /^https?:\/\/\S+$/.test(s) && s.length <= 300 ? s : undefined;
};
const html = v => (typeof v === 'string' && v.length <= MAX_HTML ? sanitizeHtml(v) : null);
const boardOf = req => (BOARDS.includes(req.params.board) ? req.params.board : null);
// 'YYYY-MM-DDTHH:mm'(한국 시간) → Date. DB에는 서버 시간대 기준으로 저장되고 조회도 Date로 비교해 일관
const kstDateTime = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}:00+09:00`)) ? new Date(`${v}:00+09:00`) : null);

// 대표·팝업 이미지로 쓸 수 있는 파일인지 (공개 파일만)
async function publicFileOrNull(id) {
    if (id === null || id === undefined || id === '') return null;
    const n = positiveInt(id);
    const file = n && (await Homepage.findFile(n));
    return file && file.visibility === 'public' ? n : undefined;
}

const handle = fn => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        console.error('admin homepage api error:', error.message);
        if (!res.headersSent) fail(res, 500, 'Server error');
    }
};

const actorNo = async req => (await Admin.findByUserId(req.userCpId, req.userId))?.mb_no ?? null;

// 쇼핑 관리 API(adminShopController)가 같은 규칙을 쓰도록 공개
exports.helpers = { intIn, flag, text, html, publicFileOrNull, actorNo };

// ── 글(공지·포트폴리오) ──
// 공지 분류(시안 46) — 비어 있는 예전 글은 공지
const NOTICE_CATEGORIES = ['notice', 'event', 'recruit'];
const MAX_ATTACH = 10; // 글 하나의 첨부 수
const MAX_ATTACH_SIZE = 5 * 1024 * 1024; // hibye.kr nginx 본문 한도(6m) 안
const MAX_BULK = 100;

exports.listPosts = handle(async (req, res) => {
    const board = boardOf(req);
    if (!board) return fail(res, 404, 'Not found');
    const page = positiveInt(req.query.page) || 1;
    const category = board === 'notice' && NOTICE_CATEGORIES.includes(req.query.category) ? req.query.category : null;
    const status = Homepage.POST_STATUSES.includes(req.query.status) ? req.query.status : null;
    const list = await Homepage.listPosts(board, { visibleOnly: false, category, status, page, size: 30 });
    res.json({ ...list, ...(board === 'notice' && { byCategory: await Homepage.countPostsByCategory(board) }) });
});

// 상단 고정 켜고 끄기(목록 스위치)
exports.pinPost = handle(async (req, res) => {
    const board = boardOf(req);
    const id = positiveInt(req.params.id);
    if (!board || !id || !(await Homepage.setPinned(board, id, flag(req.body.pinned, 0)))) return fail(res, 404, 'Not found');
    res.json({ ok: true });
});

// 목록 체크 일괄 공개·비공개·삭제
exports.bulkPosts = handle(async (req, res) => {
    const board = boardOf(req);
    if (!board) return fail(res, 404, 'Not found');
    const { ids, action } = req.body || {};
    const list = Array.isArray(ids) ? [...new Set(ids.map(positiveInt))] : [];
    if (!list.length || list.length > MAX_BULK || list.includes(null) || !['show', 'hide', 'delete'].includes(action)) return fail(res, 400, 'Invalid field');
    res.json({ ok: true, changed: await Homepage.bulkPosts(board, list, action) });
});

exports.getPost = handle(async (req, res) => {
    const board = boardOf(req);
    const id = positiveInt(req.params.id);
    const post = board && id && (await Homepage.findPost(board, id, { visibleOnly: false }));
    if (!post) return fail(res, 404, 'Not found');
    const files = (await Homepage.listFiles('post', id)).map(f => ({ id: f.id, name: f.original_name, size: f.size }));
    res.json({ post, files });
});

exports.savePost = handle(async (req, res) => {
    const board = boardOf(req);
    if (!board) return fail(res, 404, 'Not found');
    const id = req.params.id ? positiveInt(req.params.id) : null;
    if (req.params.id && (!id || !(await Homepage.findPost(board, id, { visibleOnly: false })))) return fail(res, 404, 'Not found');

    const b = req.body || {};
    const title = text(b.title, 200);
    if (!title) return fail(res, 400, 'Invalid title');
    const bodyHtml = html(b.bodyHtml ?? '');
    if (bodyHtml === null) return fail(res, 400, 'Invalid body');
    const siteUrl = optionalUrl(b.siteUrl);
    if (siteUrl === undefined) return fail(res, 400, 'Invalid url');
    const thumbnailFileId = await publicFileOrNull(b.thumbnailFileId);
    if (thumbnailFileId === undefined) return fail(res, 400, 'Invalid file');
    const client = text(b.client, 100);
    const category = text(b.category, 50);
    const sortOrder = intIn(b.sortOrder, -100000, 100000, 0);
    if (client === null || category === null || Number.isNaN(sortOrder)) return fail(res, 400, 'Invalid field');
    // 공지만: 분류·예약 게시·검색 노출 문구·첨부(시안 46-1)
    if (board === 'notice' && category && !NOTICE_CATEGORIES.includes(category)) return fail(res, 400, 'Invalid field');
    const publishAt = b.publishAt ? kstDateTime(b.publishAt) : null;
    if (b.publishAt && !publishAt) return fail(res, 400, 'Invalid date');
    const seoTitle = text(b.seoTitle, 200);
    const seoDesc = text(b.seoDesc, 300);
    if (seoTitle === null || seoDesc === null) return fail(res, 400, 'Invalid field');
    const fileIds = b.fileIds === undefined ? null : Array.isArray(b.fileIds) ? [...new Set(b.fileIds.map(positiveInt))] : [null];
    if (fileIds && (fileIds.length > MAX_ATTACH || fileIds.includes(null))) return fail(res, 400, 'Invalid file');

    const fields = {
        title,
        bodyHtml,
        thumbnailFileId,
        client: client || null,
        category: category || null,
        siteUrl,
        showOnMain: flag(b.showOnMain, 0),
        sortOrder,
        isVisible: flag(b.isVisible, 1),
        isPinned: flag(b.isPinned, 0),
        showNew: flag(b.showNew, 1),
        publishAt,
        seoTitle: seoTitle || null,
        seoDesc: seoDesc || null,
    };
    const savedId = await Homepage.savePost(board, id, fields, await actorNo(req));
    if (fileIds) await Homepage.setPostFiles(savedId, fileIds); // 안 보냈으면(예전 화면) 첨부는 그대로
    res.json({ ok: true, id: savedId });
});

exports.deletePost = handle(async (req, res) => {
    const board = boardOf(req);
    const id = positiveInt(req.params.id);
    if (!board || !id || !(await Homepage.findPost(board, id, { visibleOnly: false }))) return fail(res, 404, 'Not found');
    await Homepage.deletePost(board, id);
    res.json({ ok: true });
});

// ── FAQ ──
exports.listFaqs = handle(async (req, res) => res.json({ faqs: await Homepage.listFaqs({ visibleOnly: false }) }));

exports.saveFaq = handle(async (req, res) => {
    const id = req.params.id ? positiveInt(req.params.id) : null;
    if (req.params.id && !id) return fail(res, 404, 'Not found');
    const question = text(req.body.question, 300);
    const answerHtml = html(req.body.answerHtml ?? '');
    const category = text(req.body.category, 30);
    if (!question || answerHtml === null || category === null) return fail(res, 400, 'Invalid field');
    // 메인 페이지 노출은 최대 5개(시안 46-2)
    const showOnMain = flag(req.body.showOnMain, 0);
    if (showOnMain && (await Homepage.countMainFaqs(id)) >= Homepage.MAX_MAIN_FAQS) return fail(res, 409, 'Main limit');
    res.json({ ok: true, id: await Homepage.saveFaq(id, { question, answerHtml, isVisible: flag(req.body.isVisible, 1), category: category || null, showOnMain }) });
});

exports.deleteFaq = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    if (!id) return fail(res, 404, 'Not found');
    await Homepage.deleteFaq(id);
    res.json({ ok: true });
});

exports.moveFaq = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    const { direction } = req.body;
    if (direction !== 'up' && direction !== 'down') return fail(res, 400, 'Invalid direction');
    if (!id || !(await Homepage.moveFaq(id, direction))) return fail(res, 404, 'Not found');
    res.json({ ok: true });
});

// ── 팝업 ──
exports.listPopups = handle(async (req, res) => res.json({ popups: await Homepage.listPopups({ activeAt: null }) }));

exports.savePopup = handle(async (req, res) => {
    const id = req.params.id ? positiveInt(req.params.id) : null;
    if (req.params.id && !id) return fail(res, 404, 'Not found');
    const b = req.body || {};
    const title = text(b.title, 200);
    const startsAt = kstDateTime(b.startsAt);
    const endsAt = kstDateTime(b.endsAt);
    const linkUrl = optionalUrl(b.linkUrl);
    const imageFileId = await publicFileOrNull(b.imageFileId);
    const width = intIn(b.width, 100, 1200, 400);
    const posLeft = intIn(b.posLeft, 0, 2000, 10);
    const posTop = intIn(b.posTop, 0, 2000, 10);
    if (!title || !startsAt || !endsAt || endsAt <= startsAt) return fail(res, 400, 'Invalid period');
    if (linkUrl === undefined) return fail(res, 400, 'Invalid url');
    if (imageFileId === undefined) return fail(res, 400, 'Invalid file');
    if ([width, posLeft, posTop].some(Number.isNaN)) return fail(res, 400, 'Invalid field');
    res.json({ ok: true, id: await Homepage.savePopup(id, { title, imageFileId, linkUrl, startsAt, endsAt, posLeft, posTop, width, isVisible: flag(b.isVisible, 1) }) });
});

exports.deletePopup = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    if (!id) return fail(res, 404, 'Not found');
    await Homepage.deletePopup(id);
    res.json({ ok: true });
});

// ── 안내 페이지 ──
const slugOf = req => (/^[a-z0-9-]{1,50}$/.test(req.params.slug) ? req.params.slug : null);

exports.listPages = handle(async (req, res) => res.json({ pages: await Homepage.listPages() }));

exports.getPage = handle(async (req, res) => {
    const slug = slugOf(req);
    const page = slug && (await Homepage.getPage(slug));
    if (!page) return fail(res, 404, 'Not found');
    res.json({ page });
});

exports.savePage = handle(async (req, res) => {
    const slug = slugOf(req);
    if (!slug) return fail(res, 404, 'Not found');
    const title = text(req.body.title, 200);
    const bodyHtml = html(req.body.bodyHtml ?? '');
    // 시행일(선택) — 'YYYY-MM-DD'
    const effectiveDate = req.body.effectiveDate ? req.body.effectiveDate : null;
    if (effectiveDate !== null && !isDateIn(effectiveDate, '2000-01-01', '2999-12-31')) return fail(res, 400, 'Invalid date');
    if (!title || bodyHtml === null) return fail(res, 400, 'Invalid field');
    // 새로 만들기(create)인데 같은 주소가 있으면 거절 — 저장은 기존 본문을 버전 기록으로 옮기고 덮어씀
    if (req.body.create === true && (await Homepage.getPage(slug))) return fail(res, 409, 'Page exists');
    await Homepage.savePage(slug, title, bodyHtml, await actorNo(req), effectiveDate);
    res.json({ ok: true });
});

// 이전 버전 목록·보기·되돌리기(되돌리기도 새 버전으로 저장 — 지금 본문은 기록에 남음)
exports.listPageVersions = handle(async (req, res) => {
    const slug = slugOf(req);
    if (!slug || !(await Homepage.getPage(slug))) return fail(res, 404, 'Not found');
    res.json({ versions: await Homepage.listPageVersions(slug) });
});

exports.getPageVersion = handle(async (req, res) => {
    const slug = slugOf(req);
    const id = positiveInt(req.params.vid);
    const version = slug && id && (await Homepage.getPageVersion(slug, id));
    if (!version) return fail(res, 404, 'Not found');
    res.json({ version: { ...version, body_html: sanitizeHtml(version.body_html ?? '') } });
});

exports.restorePageVersion = handle(async (req, res) => {
    const slug = slugOf(req);
    const id = positiveInt(req.params.vid);
    const version = slug && id && (await Homepage.getPageVersion(slug, id));
    if (!version) return fail(res, 404, 'Not found');
    await Homepage.savePage(slug, version.title, sanitizeHtml(version.body_html ?? ''), await actorNo(req), version.effective_date);
    res.json({ ok: true });
});

// ── 문의함 ──
exports.summary = handle(async (req, res) => res.json({ newInquiries: await Homepage.newInquiryCount() }));

exports.listInquiries = handle(async (req, res) => {
    const kind = ['qna', 'estimate', 'quick', 'report', 'check'].includes(req.query.kind) ? req.query.kind : null;
    const status = STATUSES.includes(req.query.status) ? req.query.status : null;
    // 담당자: 'none' 미배정 · 'me' 나 · 직원 번호 / 기간: 7·30·90일(없으면 전체)
    const me = req.query.assignee === 'me' ? await actorNo(req) : null;
    const assignee = req.query.assignee === 'none' ? 'none' : (me ?? positiveInt(req.query.assignee));
    const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : null;
    res.json(await Homepage.listInquiries({ kind, status, assignee, days, page: positiveInt(req.query.page) || 1 }));
});

exports.listAssignees = handle(async (req, res) => res.json({ users: await Homepage.listAssignees(req.userCpId) }));

// 담당자 지정·해제 — 같은 회사 승인된 직원만, 지정된 사람에게 웹 알림(자기 자신이면 생략)
exports.assignInquiry = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    const inquiry = id && (await Homepage.findInquiry(id));
    if (!inquiry) return fail(res, 404, 'Not found');
    const mbNo = req.body.mbNo === null ? null : positiveInt(req.body.mbNo);
    if (req.body.mbNo !== null && !mbNo) return fail(res, 400, 'Invalid field');
    if (mbNo && !(await Homepage.listAssignees(req.userCpId)).some(u => u.mb_no === mbNo)) return fail(res, 400, 'Invalid field');
    await Homepage.setAssignee(id, mbNo);
    res.json({ ok: true });
    const actor = await actorNo(req);
    if (mbNo && mbNo !== actor && mbNo !== inquiry.assignee) {
        await notify({ cpId: req.userCpId, audience: 'user', targetMbNo: mbNo, category: 'inquiry', title: '문의 담당자로 지정됐어요', body: `${inquiry.company || inquiry.name}`, href: `/admin/homepage/inquiries?open=${id}` });
    }
});

exports.getInquiry = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    const inquiry = id && (await Homepage.findInquiry(id));
    if (!inquiry) return fail(res, 404, 'Not found');
    const files = await Homepage.listFiles('inquiry', id);
    const messages = await Homepage.listMessages(id);
    // 무료 점검 결과(시안 15-3) — 저장 때 검사·정리한 JSON. 깨져 있으면 없는 것으로
    const { check_json: checkJson, ...rest } = inquiry;
    let check = null;
    try {
        check = checkJson ? JSON.parse(checkJson) : null;
    } catch {
        check = null;
    }
    res.json({ inquiry: { ...rest, check }, messages, files: files.map(f => ({ id: f.id, name: f.original_name, mime: f.mime, size: f.size })) });
});

// 답변·내부 메모(시안 15-1) — 답변은 고객 이메일로 먼저 보내고, 보낸 뒤에만 기록(못 보내면 502 — 기록 없음)
// 답변을 보내면 신규 → 처리 중, '답변 완료로 바꾸기'면 완료
const MAX_MESSAGE = 5000;
const KST_WHEN = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric' });
exports.addInquiryMessage = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    const inquiry = id && (await Homepage.findInquiry(id));
    if (!inquiry) return fail(res, 404, 'Not found');
    const kind = req.body.kind === 'reply' ? 'reply' : req.body.kind === 'memo' ? 'memo' : null;
    const body = text(req.body.body, MAX_MESSAGE);
    if (!kind || !body) return fail(res, 400, 'Invalid field');
    let mailedTo = null;
    if (kind === 'reply') {
        if (!inquiry.email) return fail(res, 400, 'No email');
        try {
            await mailer.sendMail({
                to: inquiry.email,
                subject: '[링크비] 문의하신 내용에 답변드려요',
                text: [
                    `${inquiry.name}님, 안녕하세요. 링크비입니다.`,
                    '',
                    body,
                    '',
                    '──────────',
                    `${KST_WHEN.format(new Date(inquiry.created_at))}에 남기신 문의`,
                    String(inquiry.body ?? '').slice(0, 2000),
                    '──────────',
                    '이 메일에 바로 답장하시면 담당자에게 전달돼요.',
                    '링크비 · https://linkbe.kr',
                ].join('\n'),
            });
        } catch (error) {
            console.error('inquiry reply mail failed:', error.code || error.name);
            return fail(res, 502, 'Mail failed');
        }
        mailedTo = inquiry.email;
    }
    await Homepage.addMessage(id, { kind, body, mailedTo }, await actorNo(req));
    const status = kind === 'reply' && req.body.markDone === true ? 'done' : kind === 'reply' && inquiry.status === 'new' ? 'in_progress' : null;
    if (status) await Homepage.updateInquiry(id, { status });
    res.json({ ok: true, status: status ?? inquiry.status });
});

exports.updateInquiry = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    if (!id || !(await Homepage.findInquiry(id))) return fail(res, 404, 'Not found');
    const { status, adminMemo: memo } = req.body;
    // undefined: 메모는 그대로 / null·'': 지우기 / 문자열: 저장(2000자)
    const validMemo = memo === undefined || memo === null || (typeof memo === 'string' && memo.length <= 2000);
    if (!STATUSES.includes(status) || !validMemo) return fail(res, 400, 'Invalid field');
    const adminMemo = memo === undefined ? undefined : memo?.trim() || null;
    await Homepage.updateInquiry(id, { status, adminMemo });
    res.json({ ok: true });
});

// 첨부 내려받기 — 그 문의에 딸린 비공개 파일만, 원본 이름으로
exports.downloadInquiryFile = handle(async (req, res) => {
    const id = positiveInt(req.params.id);
    const fileId = positiveInt(req.params.fileId);
    const file = id && fileId && (await Homepage.findFile(fileId));
    if (!file || file.visibility !== 'private' || file.owner_type !== 'inquiry' || file.owner_id !== id || !isStoredName(file.stored_name)) {
        return fail(res, 404, 'Not found');
    }
    res.set('X-Content-Type-Options', 'nosniff');
    res.download(path.join(uploadDir('private'), file.stored_name), file.original_name);
});

// ── 이미지 업로드 (글 본문·대표·팝업) — 공개 파일 ──
exports.uploadImage = handle(async (req, res) => {
    const file = req.file;
    const ext = file && extOf(file.originalname);
    if (!file || file.size > MAX_IMAGE || !IMAGE_EXTS.includes(ext) || !sniffAllowed(file.buffer, ext)) return fail(res, 400, 'Invalid file');
    const stored = saveUpload(file, 'public');
    const id = await Homepage.insertFile({ visibility: 'public', ...stored });
    res.json({ ok: true, id, url: publicFileUrl(id) });
});

// ── 공지 첨부파일(시안 46-1) — 공개 파일, 글을 저장할 때 그 글에 붙음(fileIds) ──
exports.uploadAttachment = handle(async (req, res) => {
    const file = req.file;
    const ext = file && extOf(file.originalname);
    if (!file || file.size > MAX_ATTACH_SIZE || !ATTACHMENT_EXTS.includes(ext) || !sniffAllowed(file.buffer, ext)) return fail(res, 400, 'Invalid file');
    const stored = saveUpload(file, 'public');
    const id = await Homepage.insertFile({ visibility: 'public', ...stored });
    res.json({ ok: true, id, name: stored.originalName, size: file.size });
});
