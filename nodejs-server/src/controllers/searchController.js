// 상단 통합 검색 GET /api/search?q= — 권한 있는 묶음만 조회해 한 번에 응답(피그마 '관리자PC_57')
const Search = require('../models/searchModel');
const { can } = require('../utils/permissions');

const INQUIRY_KIND = { qna: '1:1 문의', estimate: '견적 요청', quick: '프로젝트 상담', report: '개선안 리포트' };
const INQUIRY_STATUS = { new: '신규', in_progress: '처리 중', done: '완료' };
const ORDER_STATUS = { pending: '결제 대기', awaiting_deposit: '입금 대기', paid: '입금 완료', completed: '완료', cancelled: '취소' };
const CLIENT_KIND = { client: '업체', own: '링크비' };
const STAFF_STATUS = { approved: '재직', pending: '승인 대기', inactive: '비활성', rejected: '거절' };
const won = n => `${Number(n).toLocaleString('ko-KR')}원`;

// 묶음 정의 — 순서가 화면 순서. allow: 권한, load: 조회, item: 화면 표시용 칸만
const GROUPS = [
    {
        key: 'inquiries',
        label: '문의',
        allow: r => can(r.perms, 'inquiries'),
        load: (r, like) => Search.inquiries(like),
        item: x => ({ id: x.id, title: `${x.company} / ${x.name}`, sub: `${x.md} · ${INQUIRY_KIND[x.kind] ?? x.kind}`, badge: INQUIRY_STATUS[x.status], href: `/admin/homepage/inquiries?open=${x.id}` }),
    },
    {
        key: 'contracts',
        label: '견적·계약서',
        allow: r => can(r.perms, 'contracts'),
        load: (r, like) => Search.contracts(r.cpId, like),
        item: x => ({ id: x.id, title: [x.company_name, x.project_name].filter(Boolean).join(' · '), sub: x.doc_no, href: `/work/contracts/${x.id}` }),
    },
    {
        key: 'orders',
        label: '결제',
        allow: r => can(r.perms, 'shop'),
        load: (r, like) => Search.orders(like),
        item: x => ({ id: x.id, title: x.product_title, sub: `${x.order_no} · ${x.buyer_name} · ${won(x.amount)}`, badge: ORDER_STATUS[x.status], href: `/admin/homepage/orders?open=${x.id}` }),
    },
    {
        key: 'members',
        label: '고객',
        allow: r => can(r.perms, 'shop'),
        load: (r, like) => Search.members(like),
        item: x => ({ id: x.id, title: x.name, sub: x.login_id || '-', ...(x.status === 'left' ? { badge: '탈퇴' } : {}), href: '/admin/homepage/customers' }),
    },
    {
        key: 'clients',
        label: '거래처',
        allow: r => can(r.perms, 'clients'),
        load: (r, like) => Search.clients(r.cpId, like),
        item: x => ({ id: x.id, title: x.name, sub: CLIENT_KIND[x.kind] ?? x.kind, href: `/work/clients/${x.id}` }),
    },
    {
        key: 'staff',
        label: '직원',
        allow: r => can(r.perms, 'members'),
        load: (r, like) => Search.staff(r.cpId, like),
        item: x => ({ id: x.mb_no, title: x.user_name, sub: x.dept_name || '부서 없음', badge: STAFF_STATUS[x.user_status], href: '/admin/members' }),
    },
];

exports.search = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 50) return res.status(400).json({ error: 'Invalid query' });

    const who = { cpId: req.userCpId, perms: req.perms }; // 묶음마다 그 메뉴 보기 권한
    const like = Search.likeOf(q);
    try {
        const groups = await Promise.all(
            GROUPS.filter(g => g.allow(who)).map(async g => {
                const { rows, total } = await g.load(who, like);
                return { key: g.key, label: g.label, total, items: rows.map(g.item) };
            }),
        );
        res.json({ groups });
    } catch (e) {
        console.error('search error:', e.message);
        res.status(500).json({ error: 'Search failed' });
    }
};
