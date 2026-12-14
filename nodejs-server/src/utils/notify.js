// 웹 알림 저장 — Slack 알림 옆에서 부름. 실패해도 throw하지 않음(원래 작업 결과에 영향 없음, 기록만)
const Notification = require('../models/notificationModel');

const AUDIENCES = ['admin', 'homepage', 'expense', 'workdoc', 'user'];
const CATEGORIES = ['inquiry', 'leave', 'pay', 'contract', 'system'];

// n = { cpId, audience, targetMbNo?, category, title, body?, href, dedupeKey? }
async function notify(n) {
    try {
        // 잘못된 값은 저장하지 않음 — href는 앱 안 주소('/...')만(다른 사이트로 보내는 링크 방지)
        if (!AUDIENCES.includes(n.audience) || !CATEGORIES.includes(n.category)) throw new Error(`bad notification ${n.audience}/${n.category}`);
        if (typeof n.href !== 'string' || !n.href.startsWith('/') || n.href.startsWith('//')) throw new Error('bad notification href');
        if (n.audience === 'user' && !n.targetMbNo) throw new Error('notification without target');
        await Notification.add(n);
    } catch (e) {
        console.error('notify failed:', e.message);
    }
}

module.exports = { notify };
