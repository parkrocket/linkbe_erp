// 사이트 설정 › 연동 — 외부 연결 상태 보기·연결 테스트 (관리자만, routes/admin.js가 requireAdmin 뒤)
// 비밀값(토큰·키·비밀번호)은 내보내지 않음 — 있는지만 봄. 바꾸는 건 서버 .env + GitHub Secrets에서만
const { WebClient } = require('@slack/web-api');
const { google } = require('googleapis');
const nodemailer = require('nodemailer');
const { kcpConfig } = require('../utils/kcp');
const User = require('../models/userModel');

const env = k => String(process.env[k] ?? '').trim();
const CHANNELS = () => ['#hibye-관리', env('SLACK_SHOP_CHANNEL') || '#결제', '#출퇴근'];

// 외부 연결은 점검에서 가짜로 바꿀 수 있게 한 곳에
exports._deps = {
    timeoutMs: 8000,
    slack: () => new WebClient(env('SLACK_BOT_TOKEN')),
    calendar: () =>
        google.calendar({
            version: 'v3',
            auth: new google.auth.JWT(env('GOOGLE_CLIENT_EMAIL'), null, env('GOOGLE_PRIVATE_KEY').replace(/\\n/g, '\n'), ['https://www.googleapis.com/auth/calendar']),
        }),
    kcpConfig,
    verifyMail: () => {
        const port = Number(env('SMTP_PORT')) || 465;
        return nodemailer.createTransport({ host: env('SMTP_HOST'), port, secure: port === 465, auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') } }).verify();
    },
};
const deps = exports._deps;

// state: ok(연결됨) | setup(설정 필요) | soon(준비 중)
function items() {
    const slack = Boolean(env('SLACK_BOT_TOKEN'));
    const calendar = Boolean(env('GOOGLE_CALENDAR_ID') && env('GOOGLE_CLIENT_EMAIL') && env('GOOGLE_PRIVATE_KEY'));
    let kcp = { ready: false, env: '' };
    try {
        kcp = deps.kcpConfig();
    } catch {
        // 설정 오류면 '설정 필요'
    }
    const mail = Boolean(env('SMTP_HOST') && env('SMTP_USER'));
    return [
        { key: 'slack', title: 'Slack 알림', state: slack ? 'ok' : 'setup', desc: '근태 신청·새 문의·결제·관리 기록 알림, 직원 개인 DM(경비 결과·새 기기 로그인)', channels: CHANNELS(), testable: true },
        { key: 'calendar', title: 'Google 캘린더', state: calendar ? 'ok' : 'setup', desc: '근태와 회사 일정을 회사 캘린더에 올려요', info: calendar ? [['연결 계정', '서비스 계정(서버에 저장됨)']] : [], testable: true },
        {
            key: 'payment',
            title: '결제 (PG)',
            state: kcp.ready ? 'ok' : 'setup',
            desc: '개인결제 카드·계좌이체 결제, 무통장입금은 관리자 확인',
            info: [['결제 대행사', 'KCP'], ['환경', kcp.env === 'live' ? '실결제' : kcp.env ? '테스트' : '-'], ['상점 키', '서버에 저장됨 · 화면에 표시 안 함']],
            testable: true,
        },
        {
            key: 'mail',
            title: '메일 발송',
            state: mail ? 'ok' : 'setup',
            desc: '비밀번호 재설정·결과 안내 메일',
            info: mail ? [['보내는 주소', env('SMTP_USER')]] : [['상태', '메일 서버(SMTP) 값이 아직 없어요']],
            testable: true,
        },
        { key: 'sms', title: '문자 발송', state: 'soon', desc: '2단계 인증번호·새 기기 로그인 문자 — 발송 업체 계약 후', testable: false },
        { key: 'siteCheck', title: '무료 점검', state: 'soon', desc: 'linkbe.kr 무료 점검 기능 — 웹사이트 쪽 기능이 끝난 뒤', testable: false },
    ];
}

exports.status = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ items: items() });
};

const withTimeout = p => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), deps.timeoutMs))]);

// 이름별 테스트 → { ok, message } (외부 오류 원문은 서버 로그만)
const TESTS = {
    slack: async req => {
        if (!env('SLACK_BOT_TOKEN')) return { ok: false, message: 'Slack 봇 토큰이 서버에 없어요.' };
        const c = deps.slack();
        await c.auth.test();
        const who = await User.findByEmailAsync(req.userId).catch(() => null);
        await c.chat.postMessage({ channel: '#hibye-관리', text: `🔌 연결 테스트 — ${who?.user_name || '관리자'}님이 사이트 설정에서 보냈어요` });
        return { ok: true, message: '연결됐어요. #hibye-관리에 시험 메시지를 보냈어요.' };
    },
    calendar: async () => {
        if (!env('GOOGLE_CALENDAR_ID')) return { ok: false, message: '캘린더 설정이 서버에 없어요.' };
        const { data } = await deps.calendar().calendars.get({ calendarId: env('GOOGLE_CALENDAR_ID') });
        return { ok: true, message: `연결됐어요. 캘린더: ${data.summary || '(이름 없음)'}` };
    },
    payment: async () => {
        const k = deps.kcpConfig();
        return k.ready
            ? { ok: true, message: `KCP 준비 완료(${k.env === 'live' ? '실결제' : '테스트'}) — 실제 결제는 하지 않았어요.` }
            : { ok: false, message: 'KCP 프로그램·상점 키 중 빠진 게 있어요. 서버 설정을 확인해 주세요.' };
    },
    mail: async () => {
        if (!env('SMTP_HOST')) return { ok: false, message: '메일 서버(SMTP) 설정이 아직 없어요.' };
        await deps.verifyMail();
        return { ok: true, message: '메일 서버에 연결됐어요.' };
    },
};

exports.test = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const run = TESTS[req.params.name];
    if (!run) return res.status(404).json({ error: 'Not found' });
    try {
        res.json(await withTimeout(run(req)));
    } catch (e) {
        console.error(`integration test ${req.params.name}:`, e.message);
        res.json({ ok: false, message: e.message === 'timeout' ? '응답이 없어요(8초). 잠시 뒤 다시 시도해 주세요.' : '연결하지 못했어요. 서버 설정(키·권한)을 확인해 주세요.' });
    }
};
