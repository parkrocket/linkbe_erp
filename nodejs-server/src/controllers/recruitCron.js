// 채용공고 자동 마감 — 매일 00:10 KST, 마감일이 지난 '자동 마감' 공고를 마감으로. 운영에서만 예약(index.js에서 require)
const cron = require('node-cron');
const Recruit = require('../models/recruitModel');

const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

async function closeExpiredJobs(today = kstToday()) {
    const n = await Recruit.closeExpired(today);
    if (n) console.log(`recruit: ${n}개 공고 자동 마감`);
    return n;
}

if (process.env.NODE_ENV === 'production') {
    cron.schedule('10 0 * * *', () => closeExpiredJobs().catch(e => console.error('recruit close cron failed:', e.message)), { timezone: 'Asia/Seoul' });
}

module.exports = { closeExpiredJobs };
