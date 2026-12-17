// 영업일 더하기(개선안 리포트 발송 마감 — 시안 15-4 '신청일로부터 영업일 5일') — 주말·공휴일(lk_holiday) 건너뜀
// start: 'YYYY-MM-DD'(한국 날짜), holidays: 'YYYY-MM-DD' 모음. 결과도 'YYYY-MM-DD'
// 날짜 계산은 UTC 정오 기준(서머타임·시간대 영향 없게)
exports.addBusinessDays = (start, days, holidays = new Set()) => {
    const d = new Date(`${start}T12:00:00Z`);
    let left = days;
    while (left > 0) {
        d.setUTCDate(d.getUTCDate() + 1);
        const day = d.getUTCDay();
        const key = d.toISOString().slice(0, 10);
        if (day !== 0 && day !== 6 && !holidays.has(key)) left--;
    }
    return d.toISOString().slice(0, 10);
};

// 지금 한국 날짜 'YYYY-MM-DD'
exports.kstToday = (now = Date.now()) => new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);
