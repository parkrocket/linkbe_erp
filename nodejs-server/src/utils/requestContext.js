// 요청마다 접속 위치(IP·브라우저)를 기억 — 기록을 쓰는 함수(권한·접속정보·연차·보안 기록)가 호출부 수정 없이 읽음
// AsyncLocalStorage: 같은 요청 안의 비동기 흐름에서만 보임. 크론·서버 시작 작업은 컨텍스트 없음 → ip·ua NULL
const { AsyncLocalStorage } = require('async_hooks');
const { normalizeIp } = require('./ipBlock');

const store = new AsyncLocalStorage();

// User-Agent → '브라우저 / OS' (대략) — 새 기기 알림·변경 기록 공용
function deviceName(ua = '') {
    const browser = /Edg\//.test(ua) ? 'Edge' : /Whale\//.test(ua) ? 'Whale' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '브라우저';
    const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
    return os ? `${browser} / ${os}` : browser;
}

const middleware = (req, res, next) => {
    const ua = String(req.headers?.['user-agent'] ?? '');
    store.run({ ip: normalizeIp(req.ip) || null, ua: ua ? deviceName(ua).slice(0, 60) : null }, next);
};

// { ip, ua } — 요청 밖이면 둘 다 null
const ctx = () => store.getStore() ?? { ip: null, ua: null };

module.exports = { middleware, ctx, deviceName };
