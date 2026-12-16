const Contract = require('../models/contractModel');
const DocSetting = require('../models/docSettingModel');
const Admin = require('../models/adminModel');
const { validateContract } = require('../utils/contractValidation');
const { isRealDate } = require('../utils/expenseValidation');
const { itemAmount, itemsTotal, contractStatus } = require('../utils/contractCalc');

// 견적·계약서 API — requireAuth·메뉴 권한(requireMenu, routes/work.js) 뒤. 모든 조회·변경은 req.userCpId 범위

const STATUSES = ['active', 'unpaid', 'paid', 'hold', 'cancelled'];
const MAX_AMOUNT = 2000000000;
const MAX_SIZE = 100;

const fail = (res, code, error) => res.status(code).json({ error });
const notFound = res => fail(res, 404, 'Not found');

const handle = fn => async (req, res) => {
    try {
        await fn(req, res);
    } catch (error) {
        console.error('work contract api error:', error.message);
        if (!res.headersSent) fail(res, 500, 'Database query error');
    }
};

// 형식이 틀린 id는 null (404 처리)
const parseId = value => (/^[1-9]\d{0,14}$/.test(String(value)) ? Number(value) : null);

// 목록 행: 상태는 contractStatus로 (SQL 필터와 같은 우선순위)
const toRow = r => ({
    id: r.id,
    docNo: r.doc_no,
    categoryId: r.category_id,
    categoryName: r.category_name,
    companyName: r.company_name,
    projectName: r.project_name,
    contractDate: r.contract_date,
    deliveryDate: r.delivery_date,
    total: r.total,
    paidAmount: r.paid_amount,
    receivable: Number(r.receivable),
    status: contractStatus({ isCancelled: !!r.is_cancelled, isHold: !!r.is_hold, isPaidFull: !!r.is_paid_full, total: r.total, paidAmount: r.paid_amount }),
    invoiceIssued: !!r.invoice_issued,
    createdAt: r.created_at,
});

const toDetail = (r, categoryName) => ({
    id: r.id,
    docNo: r.doc_no,
    categoryId: r.category_id,
    categoryName,
    companyName: r.company_name,
    bizNo: r.biz_no,
    ceoName: r.ceo_name,
    companyEmail: r.company_email,
    projectName: r.project_name,
    docDate: r.doc_date,
    contractDate: r.contract_date,
    deliveryDate: r.delivery_date,
    workPeriod: r.work_period,
    memo: r.memo,
    link1: r.link1,
    link2: r.link2,
    total: r.total,
    deposit: r.deposit,
    balance: r.balance,
    paidAmount: r.paid_amount,
    isHold: !!r.is_hold,
    isCancelled: !!r.is_cancelled,
    isPaidFull: !!r.is_paid_full,
    invoiceIssued: !!r.invoice_issued,
    opsServer1: r.ops_server1,
    opsServer2: r.ops_server2,
    opsSpend: r.ops_spend,
    opsSite: r.ops_site,
    payProductId: r.pay_product_id ?? null, // 개인결제 링크(05-7)
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    updatedAtKst: r.updated_at_kst,
    items: r.items.map(i => ({
        id: i.id, sort: i.sort, groupName: i.group_name, content: i.content, unitPrice: i.unit_price, qty: i.qty, period: i.period, note: i.note, kind: i.kind,
    })),
    managers: r.managers.map(m => ({ id: m.id, sort: m.sort, name: m.name, phone: m.phone, email: m.email, memo: m.memo })),
});

// 범위 안의 정수 쿼리 값 (잘못되면 기본값에서 가까운 쪽으로)
const clampInt = (v, def, min, max) => {
    if (v === undefined || v === '') return def; // Number('')은 0이라 따로 처리
    const n = Number(v);
    return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : def;
};

exports.list = handle(async (req, res) => {
    const { status, from, to } = req.query;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    let categoryId = null;
    if (req.query.categoryId) {
        categoryId = parseId(req.query.categoryId);
        if (!categoryId) return fail(res, 400, 'Invalid categoryId');
    }
    if (status && !STATUSES.includes(status)) return fail(res, 400, 'Invalid status');
    for (const d of [from, to]) if (d && !isRealDate(d)) return fail(res, 400, 'Invalid date');
    const page = clampInt(req.query.page, 1, 1, 1000000);
    const size = clampInt(req.query.size, 20, 1, MAX_SIZE);
    const { rows, total } = await Contract.list(req.userCpId, { categoryId, status: status || undefined, from: from || undefined, to: to || undefined, q, page, size });
    // 업체명 검색일 때만 그 업체의 입금·미수 합계
    const companyTotals = q ? await Contract.companyTotals(req.userCpId, q) : null;
    res.json({ contracts: rows.map(toRow), total, page, size, companyTotals });
});

// 목록 위 요약(상태별 건수·이번 달·미수·계산서 미발행) — 회사 전체
exports.summary = handle(async (req, res) => {
    res.json(await Contract.summary(req.userCpId));
});

exports.companies = handle(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    if (!q) return res.json({ companies: [] });
    const rows = await Contract.companies(req.userCpId, q);
    res.json({
        companies: rows.map(r => ({
            companyName: r.company_name, bizNo: r.biz_no, ceoName: r.ceo_name, companyEmail: r.company_email,
            managerName: r.manager_name, managerPhone: r.manager_phone, managerEmail: r.manager_email,
        })),
    });
});

exports.detail = handle(async (req, res) => {
    const id = parseId(req.params.id);
    const row = id && (await Contract.findById(req.userCpId, id));
    if (!row) return notFound(res);
    const category = row.category_id ? (await DocSetting.listCategories(req.userCpId)).find(c => c.id === row.category_id) : null;
    res.json({ contract: toDetail(row, category ? category.name : null) });
});

// 검사 + 금액 범위 + 빈 담당자 행 제거 → { value } | { error }
const prepare = body => {
    const checked = validateContract(body);
    if (!checked.ok) return { error: checked.error };
    const value = checked.value;
    // 품목 금액(단가×수량×기간)·합계가 범위를 넘으면 거절
    if (value.items.some(i => Math.abs(itemAmount(i)) > MAX_AMOUNT) || Math.abs(itemsTotal(value.items)) > MAX_AMOUNT) return { error: 'Invalid items' };
    value.managers = value.managers.filter(m => m.name || m.phone || m.email || m.memo);
    return { value };
};

exports.create = handle(async (req, res) => {
    const { value, error } = prepare(req.body);
    if (error) return fail(res, 400, error);
    const me = await Admin.findByUserId(req.userCpId, req.userId);
    if (!me) return fail(res, 401, 'Unauthorized');
    const id = await Contract.create(req.userCpId, value, me.mb_no);
    if (!id) return fail(res, 400, 'Invalid categoryId'); // 다른 회사 분류
    res.json({ id });
});

exports.update = handle(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const { value, error } = prepare(req.body);
    if (error) return fail(res, 400, error);
    const result = await Contract.update(req.userCpId, id, value);
    if (result === 'missing') return notFound(res);
    if (result === 'changed') return fail(res, 409, 'Contract changed');
    if (result === 'invalid') return fail(res, 400, 'Invalid categoryId');
    res.json({ ok: true });
});

exports.remove = handle(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id || !(await Contract.remove(req.userCpId, id))) return notFound(res);
    res.json({ ok: true });
});

// ── 입금 등록(시안 05-5) ──
const toPayment = p => ({
    id: p.id,
    paidOn: p.paid_on,
    amount: Number(p.amount),
    kind: p.kind,
    payer: p.payer,
    account: p.account,
    memo: p.memo,
    createdAt: p.created_at,
    createdByName: p.created_by_name ?? null,
});
const text = (v, max) => (v === undefined || v === null ? '' : typeof v === 'string' && v.trim().length <= max ? v.trim() : null);

exports.payments = handle(async (req, res) => {
    const id = parseId(req.params.id);
    const row = id && (await Contract.findById(req.userCpId, id));
    if (!row) return notFound(res);
    res.json({ payments: (await Contract.payments(req.userCpId, id)).map(toPayment) });
});

exports.addPayment = handle(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const b = req.body || {};
    const amount = Number(b.amount);
    const p = { paidOn: b.paidOn, amount, kind: b.kind, payer: text(b.payer, 100), account: text(b.account, 100), memo: text(b.memo, 200) };
    // 금액은 0이 아닌 정수(환불·조정은 음수 가능), 날짜는 실제 있는 날
    if (!isRealDate(p.paidOn) || !Number.isInteger(amount) || amount === 0 || Math.abs(amount) > MAX_AMOUNT || !Contract.PAYMENT_KINDS.includes(p.kind) || [p.payer, p.account, p.memo].includes(null))
        return fail(res, 400, 'Invalid payment');
    const me = await Admin.findByUserId(req.userCpId, req.userId);
    const result = await Contract.addPayment(req.userCpId, id, p, me?.mb_no ?? null);
    if (!result) return notFound(res);
    res.json(result);
});

exports.removePayment = handle(async (req, res) => {
    const id = parseId(req.params.id);
    const pid = parseId(req.params.pid);
    if (!id || !pid) return notFound(res);
    const result = await Contract.removePayment(req.userCpId, id, pid);
    if (!result) return notFound(res);
    res.json(result);
});

// ── 개인결제로 등록(시안 05-7) — 남은 금액으로 linkbe.kr 개인결제 상품을 만들고 링크. 개인결제 수정 권한도 필요 ──
const Product = require('../models/productModel');
const { can } = require('../utils/permissions');
const payUrl = productId => `${(process.env.SHOP_SITE_URL || 'https://linkbe.kr').replace(/\/$/, '')}/pay/${productId}`;

exports.payLink = handle(async (req, res) => {
    if (!can(req.perms, 'shop', 'edit')) return res.status(403).json({ error: 'No permission', menu: 'shop' });
    const id = parseId(req.params.id);
    const row = id && (await Contract.findById(req.userCpId, id));
    if (!row) return notFound(res);
    // 이미 만든 링크가 있고 상품이 남아 있으면 그대로
    if (row.pay_product_id && (await Product.findById(row.pay_product_id))) return res.json({ productId: row.pay_product_id, url: payUrl(row.pay_product_id), existing: true });
    const title = text(req.body?.title, 100);
    const price = Number(req.body?.price);
    if (!title || !Number.isInteger(price) || price < 100 || price > MAX_AMOUNT) return fail(res, 400, 'Invalid payment');
    const me = await Admin.findByUserId(req.userCpId, req.userId);
    const productId = await Product.save(null, { title, price, bodyHtml: '', imageFileId: null, isVisible: 1, sortOrder: 0 }, me?.mb_no ?? null);
    await Contract.setPayProduct(req.userCpId, id, productId);
    res.json({ productId, url: payUrl(productId), existing: false });
});

// ── 고객에게 보내기·발송 이력(시안 05-4·05-6, 12-16) ──
// 사용자 결정: PDF 대신 보기 링크(30일, 끊기 가능). 화면이 양식을 채운 문서(HTML·CSS)를 보내면 정제해 그대로 저장 → 고객은 보낸 그대로 봄
// 메일을 먼저 보내고 성공했을 때만 기록(실패 502). 링크 토큰은 해시만 저장
const crypto = require('crypto');
const ContractSend = require('../models/contractSendModel');
const mailer = require('../utils/mailer'); // 호출 시점 참조(점검 스크립트에서 가짜 교체)
const { sanitizeDocTemplate, sanitizeDocCss } = require('../utils/sanitizeDoc');
const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const MAX_TO = 5;
const MAX_DOC = 900 * 1024; // 직인 이미지(data:)까지 — express 1mb 안
const docBase = () => (process.env.HIBYE_URL || (process.env.NODE_ENV === 'production' ? 'https://hibye.kr' : 'http://localhost:3001')).replace(/\/+$/, '');
const KST_DAY = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' });

exports.sendDoc = handle(async (req, res) => {
    const id = parseId(req.params.id);
    const row = id && (await Contract.findById(req.userCpId, id));
    if (!row) return notFound(res);
    const b = req.body || {};
    const kind = b.kind === 'contract' ? 'contract' : b.kind === 'estimate' ? 'estimate' : null;
    const to = typeof b.to === 'string' ? [...new Set(b.to.split(/[,;\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean))] : [];
    const subject = text(b.subject, 200);
    const message = text(b.message, 3000);
    const title = text(b.title, 200);
    if (!kind || !to.length || to.length > MAX_TO || !to.every(e => EMAIL.test(e) && e.length <= 100)) return fail(res, 400, 'Invalid email');
    if (!subject || message === null || !title) return fail(res, 400, 'Invalid field');
    if (typeof b.html !== 'string' || typeof b.css !== 'string' || !b.html.trim() || b.html.length + b.css.length > MAX_DOC) return fail(res, 400, 'Invalid document');
    const html = sanitizeDocTemplate(b.html);
    const css = sanitizeDocCss(b.css);

    const token = crypto.randomBytes(32).toString('base64url');
    const until = KST_DAY.format(new Date(Date.now() + ContractSend.LINK_DAYS * 86400000));
    const label = kind === 'contract' ? '계약서' : '견적서';
    const me = await Admin.findByUserId(req.userCpId, req.userId);
    try {
        await mailer.sendMail({
            to: to.join(', '),
            ...(b.copyToMe === true && me?.user_id && { bcc: me.user_id }),
            subject,
            text: [message || `안녕하세요, 링크비입니다.\n요청하신 ${label}를 보내 드려요.`, '', `▶ ${label} 보기: ${docBase()}/doc/${token}`, `(링크는 ${until}까지 열 수 있어요. 화면에서 인쇄하거나 PDF로 저장할 수 있어요.)`, '', '링크비 드림'].join('\n'),
        });
    } catch (error) {
        console.error('contract send mail failed:', error.code || error.name);
        return fail(res, 502, 'Mail failed');
    }
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    await ContractSend.create(req.userCpId, id, { kind, to: to.join(', '), subject, message, title, css, html, tokenHash }, me?.mb_no ?? null);
    res.json({ ok: true });
});

exports.sends = handle(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id || !(await Contract.findById(req.userCpId, id))) return notFound(res);
    res.json({ sends: await ContractSend.list(req.userCpId, id) });
});

exports.revokeSend = handle(async (req, res) => {
    const id = parseId(req.params.id);
    const sid = parseId(req.params.sid);
    if (!id || !sid || !(await ContractSend.revoke(req.userCpId, id, sid))) return notFound(res);
    res.json({ ok: true });
});
