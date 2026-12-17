// 개선안 리포트 마감 하루 전 알림 — 영업일 09:00 KST, 다음 영업일이 마감인데 안 보낸 리포트를 #hibye-관리 + 담당자 웹 알림
// 운영에서만 예약(index.js에서 require). 연락처 등 개인정보는 넣지 않음
const cron = require('node-cron');
const Report = require('../models/reportModel');
const slack = require('../utils/slack');
const { notify } = require('../utils/notify');
const { escapeSlack } = require('../utils/slackEscape');
const { kstToday } = require('../utils/businessDays');

async function remindDeadlines(today = kstToday()) {
    const day = new Date(`${today}T12:00:00Z`).getUTCDay();
    const { next, isHoliday } = await Report.nextBusinessDay(today);
    if (day === 0 || day === 6 || isHoliday) return 0; // 쉬는 날엔 안 보냄(다음 영업일 아침에 '오늘 마감'으로 안 겹치게 하루 전 영업일에만)
    const rows = await Report.dueOn(next);
    if (!rows.length) return 0;
    const lines = rows.map(r => `• ${r.code} ${escapeSlack(r.host)} — ${r.assignee_name ? escapeSlack(r.assignee_name) : '담당자 미배정'} → https://hibye.kr/admin/reports/${r.id}`);
    try {
        await slack.sendSlackMessage('#hibye-관리', `[개선안 리포트] 내일(${next}) 발송 마감 ${rows.length}건\n${lines.join('\n')}`);
    } catch (error) {
        console.error('report remind slack failed:', error.message);
    }
    for (const r of rows.filter(x => x.assignee)) {
        await notify({ cpId: r.cp_id, audience: 'user', targetMbNo: r.assignee, category: 'inquiry', title: '개선안 리포트 발송 마감이 내일이에요', body: `${r.host} · ${r.code}`, href: `/admin/reports/${r.id}`, dedupeKey: `report-due:${r.id}:${next}` });
    }
    return rows.length;
}

if (process.env.NODE_ENV === 'production') {
    cron.schedule('0 9 * * *', () => remindDeadlines().catch(e => console.error('report remind cron failed:', e.message)), { timezone: 'Asia/Seoul' });
}

module.exports = { remindDeadlines };
