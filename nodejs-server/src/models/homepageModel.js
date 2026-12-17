const pool = require('../config/dbPromise');

// 회사 홈페이지(linkbe.kr) 콘텐츠·문의·파일 — hp_ 테이블
// 공개 조회(visibleOnly)는 숨김 글을 절대 내보내지 않음. 모든 값은 바인딩
const Homepage = {};

const POST_LIST_COLUMNS =
    'id, board, title, thumbnail_file_id, client, category, site_url, show_on_main, sort_order, is_visible, is_pinned, show_new, publish_at, view_count, created_at, updated_at';
const POST_COLUMNS = `${POST_LIST_COLUMNS}, body_html, seo_title, seo_desc`;
// 공개 = 보이기 + 게시 시각이 지남(예약 게시 전에는 숨김 — 시안 46-1)
const PUBLISHED = 'is_visible = 1 AND (publish_at IS NULL OR publish_at <= NOW())';
// 관리 목록 상태 거르기 — 예약 = 보이기인데 게시 시각 전
const STATUS_WHERE = { visible: PUBLISHED, hidden: 'is_visible = 0', scheduled: 'is_visible = 1 AND publish_at > NOW()' };
Homepage.POST_STATUSES = Object.keys(STATUS_WHERE);

// ── 글(공지·포트폴리오) ──
// 정렬: 상단 고정 → 순서값(포트폴리오) → 게시일 최신
Homepage.listPosts = async (board, { visibleOnly = true, mainOnly = false, category = null, status = null, page = 1, size = 20 } = {}) => {
    const where = ['board = ?', ...(visibleOnly ? [PUBLISHED] : []), ...(mainOnly ? ['show_on_main = 1'] : []), ...(status ? [STATUS_WHERE[status]] : [])];
    const params = [board];
    // 분류: 'notice'는 비어 있는 예전 글도 공지로 셈
    if (category === 'notice') where.push("(category IS NULL OR category IN ('', 'notice'))");
    else if (category) {
        where.push('category = ?');
        params.push(category);
    }
    const w = where.join(' AND ');
    const [rows] = await pool.query(
        `SELECT ${POST_LIST_COLUMNS} FROM hp_post WHERE ${w} ORDER BY is_pinned DESC, sort_order DESC, COALESCE(publish_at, created_at) DESC, id DESC LIMIT ? OFFSET ?`,
        [...params, size, (page - 1) * size],
    );
    const [[{ n }]] = await pool.query(`SELECT COUNT(*) AS n FROM hp_post WHERE ${w}`, params);
    return { rows, total: Number(n) };
};

// 관리 목록 분류별 건수(시안 46 '전체 4 · 공지 2 …') — 빈 분류는 공지
Homepage.countPostsByCategory = async board => {
    const [rows] = await pool.query(
        "SELECT CASE WHEN category IS NULL OR category = '' THEN 'notice' ELSE category END AS c, COUNT(*) AS n FROM hp_post WHERE board = ? GROUP BY c",
        [board],
    );
    return Object.fromEntries(rows.map(r => [r.c, Number(r.n)]));
};

Homepage.findPost = async (board, id, { visibleOnly = true } = {}) => {
    const [rows] = await pool.query(`SELECT ${POST_COLUMNS} FROM hp_post WHERE board = ? AND id = ?${visibleOnly ? ` AND ${PUBLISHED}` : ''}`, [board, id]);
    return rows[0];
};

// 공개 화면에서 글을 열 때 조회수 +1(게시된 글만)
Homepage.addView = (board, id) => pool.query(`UPDATE hp_post SET view_count = view_count + 1 WHERE board = ? AND id = ? AND ${PUBLISHED}`, [board, id]);

// 목록 체크 일괄 공개·비공개·삭제(시안 46). 삭제한 글의 첨부는 주인 없음으로(파일은 남김)
Homepage.bulkPosts = async (board, ids, action) => {
    if (action === 'delete') {
        const [own] = await pool.query('SELECT id FROM hp_post WHERE board = ? AND id IN (?)', [board, ids]);
        if (!own.length) return 0;
        const mine = own.map(r => r.id);
        await pool.query("UPDATE hp_file SET owner_type = NULL, owner_id = NULL WHERE owner_type = 'post' AND owner_id IN (?)", [mine]);
        const [r] = await pool.query('DELETE FROM hp_post WHERE board = ? AND id IN (?)', [board, mine]);
        return r.affectedRows;
    }
    const [r] = await pool.query('UPDATE hp_post SET is_visible = ? WHERE board = ? AND id IN (?)', [action === 'show' ? 1 : 0, board, ids]);
    return r.affectedRows;
};

Homepage.setPinned = async (board, id, pinned) => {
    const [r] = await pool.query('UPDATE hp_post SET is_pinned = ? WHERE board = ? AND id = ?', [pinned, board, id]);
    return r.affectedRows > 0;
};

// 글 첨부 — 주인 없는 공개 파일이나 이 글의 파일만 붙이고, 목록에서 뺀 파일은 떼어 냄
Homepage.setPostFiles = async (postId, fileIds) => {
    if (fileIds.length) {
        await pool.query("UPDATE hp_file SET owner_type = NULL, owner_id = NULL WHERE owner_type = 'post' AND owner_id = ? AND id NOT IN (?)", [postId, fileIds]);
        await pool.query(
            "UPDATE hp_file SET owner_type = 'post', owner_id = ? WHERE id IN (?) AND visibility = 'public' AND (owner_type IS NULL OR (owner_type = 'post' AND owner_id = ?))",
            [postId, fileIds, postId],
        );
    } else {
        await pool.query("UPDATE hp_file SET owner_type = NULL, owner_id = NULL WHERE owner_type = 'post' AND owner_id = ?", [postId]);
    }
};

// fields: { title, bodyHtml(정제됨), thumbnailFileId, client, category, siteUrl, showOnMain, sortOrder, isVisible, isPinned, showNew, publishAt, seoTitle, seoDesc }
Homepage.savePost = async (board, id, f, mbNo) => {
    const values = [f.title, f.bodyHtml, f.thumbnailFileId, f.client, f.category, f.siteUrl, f.showOnMain, f.sortOrder, f.isVisible, f.isPinned, f.showNew, f.publishAt, f.seoTitle, f.seoDesc];
    if (!id) {
        const [result] = await pool.query(
            'INSERT INTO hp_post (title, body_html, thumbnail_file_id, client, category, site_url, show_on_main, sort_order, is_visible, is_pinned, show_new, publish_at, seo_title, seo_desc, board, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [...values, board, mbNo],
        );
        return result.insertId;
    }
    await pool.query(
        'UPDATE hp_post SET title = ?, body_html = ?, thumbnail_file_id = ?, client = ?, category = ?, site_url = ?, show_on_main = ?, sort_order = ?, is_visible = ?, is_pinned = ?, show_new = ?, publish_at = ?, seo_title = ?, seo_desc = ? WHERE id = ? AND board = ?',
        [...values, id, board],
    );
    return id;
};

Homepage.deletePost = (board, id) => pool.query('DELETE FROM hp_post WHERE id = ? AND board = ?', [id, board]);

// ── FAQ ──
Homepage.MAX_MAIN_FAQS = 5; // 메인 페이지 노출 최대(시안 46-2)

Homepage.listFaqs = async ({ visibleOnly = true, mainOnly = false } = {}) => {
    const where = [...(visibleOnly ? ['is_visible = 1'] : []), ...(mainOnly ? ['show_on_main = 1'] : [])];
    const [rows] = await pool.query(
        `SELECT id, question, answer_html, category, show_on_main, sort_order, is_visible FROM hp_faq${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY sort_order, id${mainOnly ? ` LIMIT ${Homepage.MAX_MAIN_FAQS}` : ''}`,
    );
    return rows;
};

// 메인 노출 중인 다른 질문 수(이 질문 제외)
Homepage.countMainFaqs = async excludeId => {
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM hp_faq WHERE show_on_main = 1 AND id <> ?', [excludeId ?? 0]);
    return Number(n);
};

Homepage.saveFaq = async (id, { question, answerHtml, isVisible, category = null, showOnMain = 0 }) => {
    if (!id) {
        const [result] = await pool.query(
            'INSERT INTO hp_faq (question, answer_html, is_visible, category, show_on_main, sort_order) SELECT ?, ?, ?, ?, ?, COALESCE(MAX(sort_order), 0) + 1 FROM hp_faq',
            [question, answerHtml, isVisible, category, showOnMain],
        );
        return result.insertId;
    }
    await pool.query('UPDATE hp_faq SET question = ?, answer_html = ?, is_visible = ?, category = ?, show_on_main = ? WHERE id = ?', [question, answerHtml, isVisible, category, showOnMain, id]);
    return id;
};

Homepage.deleteFaq = id => pool.query('DELETE FROM hp_faq WHERE id = ?', [id]);

// 이웃과 자리 바꾸기 — 전체를 1부터 다시 매김(같은 순서값도 정상 처리). 반환: 대상이 있었는지
Homepage.moveFaq = async (id, direction) => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [rows] = await conn.query('SELECT id, sort_order FROM hp_faq ORDER BY sort_order, id FOR UPDATE');
        const index = rows.findIndex(r => r.id === id);
        if (index < 0) {
            await conn.rollback();
            return false;
        }
        const target = direction === 'up' ? index - 1 : index + 1;
        if (target >= 0 && target < rows.length) [rows[index], rows[target]] = [rows[target], rows[index]];
        for (const [i, row] of rows.entries()) {
            if (row.sort_order !== i + 1) await conn.query('UPDATE hp_faq SET sort_order = ? WHERE id = ?', [i + 1, row.id]);
        }
        await conn.commit();
        return true;
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

// ── 팝업 ── activeAt: 공개(그 시각에 보이는 것만), null: 관리(전체)
Homepage.listPopups = async ({ activeAt = null } = {}) => {
    const columns = 'id, title, image_file_id, link_url, starts_at, ends_at, pos_left, pos_top, width, is_visible';
    const [rows] = activeAt
        ? await pool.query(`SELECT ${columns} FROM hp_popup WHERE is_visible = 1 AND starts_at <= ? AND ends_at >= ? ORDER BY id DESC`, [activeAt, activeAt])
        : await pool.query(`SELECT ${columns} FROM hp_popup ORDER BY id DESC`);
    return rows;
};

// fields: { title, imageFileId, linkUrl, startsAt, endsAt, posLeft, posTop, width, isVisible }
Homepage.savePopup = async (id, f) => {
    const values = [f.title, f.imageFileId, f.linkUrl, f.startsAt, f.endsAt, f.posLeft, f.posTop, f.width, f.isVisible];
    if (!id) {
        const [result] = await pool.query(
            'INSERT INTO hp_popup (title, image_file_id, link_url, starts_at, ends_at, pos_left, pos_top, width, is_visible) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            values,
        );
        return result.insertId;
    }
    await pool.query(
        'UPDATE hp_popup SET title = ?, image_file_id = ?, link_url = ?, starts_at = ?, ends_at = ?, pos_left = ?, pos_top = ?, width = ?, is_visible = ? WHERE id = ?',
        [...values, id],
    );
    return id;
};

Homepage.deletePopup = id => pool.query('DELETE FROM hp_popup WHERE id = ?', [id]);

// ── 안내 페이지 ──
Homepage.listPages = async () => {
    const [rows] = await pool.query("SELECT slug, title, DATE_FORMAT(effective_date, '%Y-%m-%d') AS effective_date, version, updated_at FROM hp_page ORDER BY slug");
    return rows;
};

Homepage.getPage = async slug => {
    const [rows] = await pool.query("SELECT slug, title, body_html, DATE_FORMAT(effective_date, '%Y-%m-%d') AS effective_date, version, updated_at FROM hp_page WHERE slug = ?", [slug]);
    return rows[0];
};

// 저장 = 지금 본문을 버전 기록(hp_page_version)에 옮기고 새 본문·버전+1(시안 19 '바꾸기 전 버전도 남아요')
Homepage.savePage = async (slug, title, bodyHtml, mbNo, effectiveDate = null) => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [[cur]] = await conn.query('SELECT title, body_html, effective_date, version, updated_by, updated_at FROM hp_page WHERE slug = ? FOR UPDATE', [slug]);
        if (cur) {
            await conn.query(
                'INSERT INTO hp_page_version (slug, version, title, body_html, effective_date, saved_by, saved_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [slug, cur.version, cur.title, cur.body_html, cur.effective_date, cur.updated_by, cur.updated_at],
            );
            await conn.query('UPDATE hp_page SET title = ?, body_html = ?, effective_date = ?, version = version + 1, updated_by = ? WHERE slug = ?', [title, bodyHtml, effectiveDate, mbNo, slug]);
        } else {
            await conn.query('INSERT INTO hp_page (slug, title, body_html, effective_date, version, updated_by) VALUES (?, ?, ?, ?, 1, ?)', [slug, title, bodyHtml, effectiveDate, mbNo]);
        }
        await conn.commit();
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

Homepage.listPageVersions = async slug => {
    const [rows] = await pool.query(
        `SELECT v.id, v.version, v.title, DATE_FORMAT(v.effective_date, '%Y-%m-%d') AS effective_date, v.saved_at, u.user_name AS saved_by_name
         FROM hp_page_version v LEFT JOIN lk_user u ON u.mb_no = v.saved_by WHERE v.slug = ? ORDER BY v.version DESC LIMIT 50`,
        [slug],
    );
    return rows;
};

Homepage.getPageVersion = async (slug, id) => {
    const [rows] = await pool.query("SELECT id, version, title, body_html, DATE_FORMAT(effective_date, '%Y-%m-%d') AS effective_date FROM hp_page_version WHERE slug = ? AND id = ?", [slug, id]);
    return rows[0];
};

// ── 문의 ──
const INQUIRY_COLUMNS = 'id, kind, name, phone, company, email, category, contact_method, body, check_json, status, admin_memo, assignee, created_at';

// conn: 첨부와 함께 저장하는 트랜잭션 연결(없으면 pool)
// check: 무료 점검 결과 요약(검사·정리된 객체, kind 'check'만) → check_json
Homepage.createInquiry = async ({ kind, name, phone, company, email, category, contactMethod, body, check = null, ip }, conn = pool) => {
    const [result] = await conn.query(
        'INSERT INTO hp_inquiry (kind, name, phone, company, email, category, contact_method, body, check_json, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [kind, name, phone, company, email, category, contactMethod, body, check ? JSON.stringify(check) : null, ip],
    );
    return result.insertId;
};

// 문의 + 첨부를 한 트랜잭션으로 (하나라도 실패하면 둘 다 취소)
// 접수 번호 — 접수일 + 그날 몇 번째(저장은 안 함, id로 다시 계산). 무료 점검 상담은 LB-CS, 그 밖 문의는 QNA (12-17 완료 화면 시안)
Homepage.inquiryCode = async (id, kind) => {
    const [[row]] = await pool.query("SELECT DATE_FORMAT(i.created_at, '%Y%m%d') AS d, (SELECT COUNT(*) FROM hp_inquiry j WHERE j.created_at >= DATE(i.created_at) AND j.id <= i.id) AS n FROM hp_inquiry i WHERE i.id = ?", [id]);
    if (!row) return null;
    return `${kind === 'check' ? 'LB-CS' : 'QNA'}-${row.d}-${String(row.n).padStart(4, '0')}`;
};

Homepage.createInquiryWithFiles = async (inquiry, files) => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const id = await Homepage.createInquiry(inquiry, conn);
        for (const f of files) await Homepage.insertFile({ ownerType: 'inquiry', ownerId: id, visibility: 'private', ...f }, conn);
        await conn.commit();
        return id;
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

// 보관 기간이 지난 문의와 첨부 행을 한 트랜잭션에서 삭제 → 지울 파일 이름을 돌려줌(파일은 커밋 뒤 호출한 쪽이 삭제)
Homepage.purgeInquiriesOlderThan = async years => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [rows] = await conn.query('SELECT id FROM hp_inquiry WHERE created_at < NOW() - INTERVAL ? YEAR FOR UPDATE', [years]);
        const ids = rows.map(r => r.id);
        let files = [];
        if (ids.length) {
            const [fileRows] = await conn.query("SELECT stored_name FROM hp_file WHERE owner_type = 'inquiry' AND owner_id IN (?)", [ids]);
            files = fileRows.map(f => f.stored_name);
            await conn.query("DELETE FROM hp_file WHERE owner_type = 'inquiry' AND owner_id IN (?)", [ids]);
            await conn.query('DELETE FROM hp_inquiry_message WHERE inquiry_id IN (?)', [ids]); // 답변·메모도 같이(3년 보관)
            await conn.query('DELETE FROM hp_inquiry WHERE id IN (?)', [ids]);
        }
        await conn.commit();
        return { inquiries: ids.length, files };
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

// 아직 확인하지 않은 문의(상태 new) 건수 — 관리 대시보드·메뉴 배지
Homepage.newInquiryCount = async () => {
    const [rows] = await pool.query("SELECT COUNT(*) AS n FROM hp_inquiry WHERE status = 'new'");
    return Number(rows[0].n);
};

// assignee: null(전체) | 'none'(미배정) | 직원 번호, days: 최근 N일(null이면 전체) — 시안 15 담당자·기간 거르기
Homepage.listInquiries = async ({ kind = null, status = null, assignee = null, days = null, page = 1, size = 30 } = {}) => {
    const conds = [
        ...(kind ? ['i.kind = ?'] : []),
        ...(status ? ['i.status = ?'] : []),
        ...(assignee === 'none' ? ['i.assignee IS NULL'] : assignee ? ['i.assignee = ?'] : []),
        ...(days ? ['i.created_at >= NOW() - INTERVAL ? DAY'] : []),
    ];
    const where = conds.length ? ` WHERE ${conds.join(' AND ')}` : '';
    const params = [...(kind ? [kind] : []), ...(status ? [status] : []), ...(assignee && assignee !== 'none' ? [assignee] : []), ...(days ? [days] : [])];
    // 목록은 본문 제외 (개인정보 최소)
    const [rows] = await pool.query(
        `SELECT i.id, i.kind, i.name, i.company, i.category, i.status, i.created_at, i.assignee, u.user_name AS assignee_name,
                CAST(JSON_EXTRACT(i.check_json, '$.counts.bad') AS UNSIGNED) AS check_urgent
         FROM hp_inquiry i LEFT JOIN lk_user u ON u.mb_no = i.assignee${where} ORDER BY i.id DESC LIMIT ? OFFSET ?`,
        [...params, size, (page - 1) * size],
    );
    const [[{ n }]] = await pool.query(`SELECT COUNT(*) AS n FROM hp_inquiry i${where}`, params);
    // 상태 탭 건수 — 종류 거름만 적용(상태 거름과 무관하게 탭마다 건수)
    const [counts] = await pool.query(
        `SELECT status, COUNT(*) AS n FROM hp_inquiry${kind ? ' WHERE kind = ?' : ''} GROUP BY status`,
        kind ? [kind] : [],
    );
    const byStatus = Object.fromEntries(counts.map(c => [c.status, Number(c.n)]));
    return { rows, total: Number(n), byStatus };
};

Homepage.findInquiry = async id => {
    const [rows] = await pool.query(`SELECT ${INQUIRY_COLUMNS} FROM hp_inquiry WHERE id = ?`, [id]);
    return rows[0];
};

// adminMemo undefined면 상태만 바꿈 (메모를 지우지 않게)
Homepage.updateInquiry = (id, { status, adminMemo }) =>
    adminMemo === undefined
        ? pool.query('UPDATE hp_inquiry SET status = ? WHERE id = ?', [status, id])
        : pool.query('UPDATE hp_inquiry SET status = ?, admin_memo = ? WHERE id = ?', [status, adminMemo, id]);

// 답변·내부 메모(시안 15-1) — 오래된 순, 쓴 사람 이름
Homepage.listMessages = async inquiryId => {
    const [rows] = await pool.query(
        'SELECT m.id, m.kind, m.body, m.mailed_to, m.created_at, u.user_name AS author_name FROM hp_inquiry_message m LEFT JOIN lk_user u ON u.mb_no = m.created_by WHERE m.inquiry_id = ? ORDER BY m.id',
        [inquiryId],
    );
    return rows;
};

Homepage.addMessage = async (inquiryId, { kind, body, mailedTo = null }, mbNo) => {
    const [r] = await pool.query('INSERT INTO hp_inquiry_message (inquiry_id, kind, body, mailed_to, created_by) VALUES (?, ?, ?, ?, ?)', [inquiryId, kind, body, mailedTo, mbNo]);
    return r.insertId;
};

// 담당자 지정(시안 15) — null이면 미배정
Homepage.setAssignee = (id, mbNo) => pool.query('UPDATE hp_inquiry SET assignee = ? WHERE id = ?', [mbNo, id]);

// 담당자로 고를 수 있는 직원 — 같은 회사 승인된 직원
Homepage.listAssignees = async cpId => {
    const [rows] = await pool.query("SELECT mb_no, user_name FROM lk_user WHERE cp_id = ? AND user_status = 'approved' ORDER BY user_name", [cpId]);
    return rows;
};

// 스팸 판정용 — 같은 IP의 최근 N분 접수 건수
Homepage.countRecentByIp = async (ip, minutes) => {
    const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM hp_inquiry WHERE ip = ? AND created_at >= NOW() - INTERVAL ? MINUTE', [
        ip,
        minutes,
    ]);
    return Number(n);
};

// ── 파일 ──
Homepage.insertFile = async ({ ownerType = null, ownerId = null, visibility, originalName, storedName, mime, size }, conn = pool) => {
    const [result] = await conn.query(
        'INSERT INTO hp_file (owner_type, owner_id, visibility, original_name, stored_name, mime, size) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [ownerType, ownerId, visibility, originalName, storedName, mime, size],
    );
    return result.insertId;
};

Homepage.findFile = async id => {
    const [rows] = await pool.query(
        'SELECT id, owner_type, owner_id, visibility, original_name, stored_name, mime, size FROM hp_file WHERE id = ?',
        [id],
    );
    return rows[0];
};

Homepage.listFiles = async (ownerType, ownerId) => {
    const [rows] = await pool.query(
        'SELECT id, original_name, mime, size FROM hp_file WHERE owner_type = ? AND owner_id = ? ORDER BY id',
        [ownerType, ownerId],
    );
    return rows;
};

module.exports = Homepage;
