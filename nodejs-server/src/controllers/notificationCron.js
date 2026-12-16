// 웹 알림 크론 — 계약 만료 알림(매일 09:00 KST), 90일 지난 알림 정리(매일 03:30 KST). 운영에서만 예약(index.js)
const cron = require('node-cron');
const pool = require('../config/dbPromise');
const Notification = require('../models/notificationModel');
const { notify } = require('../utils/notify');

const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

// 진행 중 계약 중 종료일이 오늘부터 60·30·7일 뒤인 것(계약마다 고른 알림 시작 이하만) → 업무 문서 권한자에게. 같은 날 다시 돌려도 dedupe 키로 한 번만
async function contractAlerts(today = kstToday()) {
    const [rows] = await pool.query(
        `SELECT * FROM (
             SELECT id, cp_id, company_name, DATE_FORMAT(end_date, '%Y-%m-%d') AS end_date, DATEDIFF(end_date, ?) AS d, alert_days
             FROM wk_site_contract WHERE status = 'run' AND end_date IS NOT NULL
         ) x WHERE x.d IN (60, 30, 7) AND x.d <= x.alert_days`,
        [today],
    );
    for (const r of rows) {
        await notify({
            cpId: r.cp_id,
            audience: 'siteContracts',
            category: 'contract',
            title: `계약 만료 D-${r.d} · ${r.company_name}`,
            body: `종료일 ${r.end_date}`,
            href: '/work/site-contracts',
            dedupeKey: `site-contract:${r.id}:${r.end_date}:D-${r.d}`,
        });
    }
}

if (process.env.NODE_ENV === 'production') {
    cron.schedule('0 9 * * *', () => contractAlerts().catch(e => console.error('contract alert cron failed:', e.message)), { timezone: 'Asia/Seoul' });
    cron.schedule('30 3 * * *', () => Notification.purge(90).catch(e => console.error('notification purge failed:', e.message)), { timezone: 'Asia/Seoul' });
}

module.exports = { contractAlerts };
