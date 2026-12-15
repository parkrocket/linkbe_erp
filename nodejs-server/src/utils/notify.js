// 웹 알림 저장 — Slack 알림 옆에서 부름. 실패해도 throw하지 않음(원래 작업 결과에 영향 없음, 기록만)
const Notification = require('../models/notificationModel');
const pool = require('../config/dbPromise');
const { MENUS } = require('./permissions');

// 받는 쪽 = 메뉴 키(그 메뉴 보기 권한자) 또는 'user'(targetMbNo 본인)
const AUDIENCES = [...MENUS.map(m => m.key), 'user'];
const CATEGORIES = ['inquiry', 'leave', 'pay', 'contract', 'system', 'recruit'];

// n = { cpId, audience, targetMbNo?, category, title, body?, href, dedupeKey? }
async function notify(n) {
    try {
        // 잘못된 값은 저장하지 않음 — href는 앱 안 주소('/...')만(다른 사이트로 보내는 링크 방지)
        if (!AUDIENCES.includes(n.audience) || !CATEGORIES.includes(n.category)) throw new Error(`bad notification ${n.audience}/${n.category}`);
        if (typeof n.href !== 'string' || !n.href.startsWith('/') || n.href.startsWith('//')) throw new Error('bad notification href');
        if (n.audience === 'user' && !n.targetMbNo) throw new Error('notification without target');
        return await Notification.add(n); // 새로 저장했으면 true(같은 dedupeKey면 false)
    } catch (e) {
        console.error('notify failed:', e.message);
        return false;
    }
}

// 근태 신청 알림(근태 현황 메뉴) — 웹·Slack 신청 공통. 날짜는 'MM/DD' 쉼표로
const LEAVE_LABEL = { day: '연차', half: '반차', quarter: '반반차', vacation: '휴가', home: '재택' };
async function notifyLeave(userId, type, dates) {
    try {
        const [[u]] = await pool.query('SELECT user_name, cp_id FROM lk_user WHERE user_id = ?', [userId]);
        if (!u) return;
        const days = dates.map(d => String(d).slice(5, 10).replace('-', '/')).join(', ');
        await notify({ cpId: u.cp_id, audience: 'leaves', category: 'leave', title: `${LEAVE_LABEL[type] ?? type} 신청 · ${u.user_name}`, body: days, href: '/admin/leaves' });
    } catch (e) {
        console.error('notify leave failed:', e.message);
    }
}

module.exports = { notify, notifyLeave };
