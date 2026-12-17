const express = require('express');
const cors = require('cors'); // CORS 미들웨어 불러오기
const dotenv = require('dotenv');

// 환경 변수 로드
if (process.env.NODE_ENV === 'production') {
    dotenv.config({ path: '.env.production' });
} else {
    dotenv.config();
}

console.log(process.env.DB_HOST);

const app = express();

const port = 5000;

const requestIp = require('request-ip');
const { requireAuth } = require('./middlewares/requireAuth');
const { requireMenu } = require('./middlewares/requireMenu');
const { requireAdmin } = require('./middlewares/requireAdmin');
const { keepRawBody } = require('./middlewares/verifySlack');

app.use(cors()); // CORS 미들웨어 사용

// 매일 자정 출근상태 초기화 크론 — 로컬이 운영 DB에 붙으므로 운영에서만 실행
if (process.env.NODE_ENV === 'production') {
    require('./controllers/userCron.js');
    require('./controllers/homepageCron.js'); // 홈페이지 문의 3년 보관 후 삭제
    require('./controllers/shopCron.js'); // 개인결제 주문 5년 보관·결제 대기 7일 후 삭제
    require('./controllers/holidayCron.js'); // 공휴일(특일정보 API) 매일 갱신
    require('./controllers/notificationCron.js'); // 계약 만료 알림·90일 지난 알림 정리
    require('./controllers/recruitCron.js'); // 마감일 지난 채용공고 자동 마감
    require('./controllers/reportCron.js'); // 개선안 리포트 발송 마감 하루 전 알림
}

app.use(requestIp.mw());
// 실제 클라이언트 IP(req.ip) — 로드밸런서·nginx만 신뢰 (config/trustProxy.js)
app.set('trust proxy', require('./config/trustProxy').TRUST_PROXY);

// 환경 변수 로드
if (process.env.NODE_ENV === 'production') {
    dotenv.config({ path: '.env.production' });
} else {
    dotenv.config();
}

// CORS 설정

// JSON 요청을 파싱하는 미들웨어
// verify: Slack 서명 검증용 원문 보관
// limit: 관리자 글 본문(최대 500KB HTML)이 들어가도록 1MB (기본 100KB)
app.use(express.json({ limit: '1mb', verify: keepRawBody }));

// 차단 IP(관리 '차단 IP')는 로그인·직원 API 403 — 공개 API(linkbe.kr)·Slack은 제외 (utils/ipBlock.js)
const ipBlock = require('./utils/ipBlock');
// 요청마다 접속 위치(IP·브라우저) — 변경 기록이 읽음(requestContext)
app.use('/api', require('./utils/requestContext').middleware);
app.use('/api', ipBlock.blockMiddleware);
// 화면 서버(proxy.ts)가 페이지 진입 차단에 쓰는 목록 — 서버 안에서 직접 부른 요청만
app.get('/api/internal/blocked-ips', ipBlock.internalList);

// /api 전체에 로그인(JWT 쿠키) 검사 — 예외 경로는 requireAuth.js 참고
app.use('/api', requireAuth);

// 라우터 설정

const listRoutes = require('./routes/list');
const userRoutes = require('./routes/user');
const gtwRoutes = require('./routes/gtw');
const companyRoutes = require('./routes/company');
const slackRoutes = require('./routes/slack');
const vacationRoutes = require('./routes/vacation');
const applyRoutes = require('./routes/apply');
const calendarRoutes = require('./routes/calendar');

app.use('/api/users', userRoutes);

app.use('/api/gtw', gtwRoutes);

app.use('/api/list', listRoutes);

app.use('/api/company', companyRoutes);

app.use('/api/slack', slackRoutes);

app.use('/api/vacation', vacationRoutes);

app.use('/api/apply', applyRoutes);

app.use('/api/calendar', calendarRoutes);

// 공휴일 목록 — 로그인한 직원 누구나 (근태 신청 달력·관리 근태 달력 표시용)
app.get('/api/holidays', require('./controllers/holidayController').list);

// 상단 통합 검색 — 로그인한 직원, 묶음은 컨트롤러가 권한으로 고름
app.get('/api/search', require('./controllers/searchController').search);

// 웹 알림 — 로그인한 직원 본인 기준
app.use('/api/notifications', require('./routes/notification'));

// 회사 홈페이지(linkbe.kr) 공개 API — 로그인 없음
app.use('/api/public/homepage', require('./routes/publicHomepage'));
app.use('/api/public/shop', require('./routes/publicShop'));
app.use('/api/public/doc', require('./routes/publicDoc')); // 견적·계약서 보기 링크(12-16)

// 웹사이트 관리 API — 메뉴 권한(requireMenu: 읽기는 보기, 저장은 수정). 홈페이지는 메뉴가 여러 개라 라우터 안에서
app.use('/api/admin/homepage', require('./routes/adminHomepage'));
app.use('/api/admin/shop', requireMenu('shop'), require('./routes/adminShop'));
app.use('/api/admin/recruit', requireMenu('recruit'), require('./routes/adminRecruit')); // 채용(공고·지원자)
app.use('/api/admin/reports', requireMenu('inquiries'), require('./routes/adminReport')); // 개선안 리포트(12-17) — 문의 메뉴 권한

// 직원 업무 도구(경비 등) — requireAuth 뒤, 권한은 컨트롤러에서 확인
// 깨진 JSON은 /api/work에서만 400 Invalid JSON(다른 경로 동작은 그대로)
const workRoutes = require('./routes/work');
app.use('/api/work', workRoutes, workRoutes.jsonError);

// 계정·권한 — 관리는 최고 관리자만, 권한 없음 화면(묶음 안내·요청)은 로그인 직원
const permissionRoutes = require('./routes/permission');
app.use('/api/admin/permissions', requireAdmin, permissionRoutes.admin);
app.use('/api/permissions', permissionRoutes.member);

// 관리 API — requireAuth(위 /api 전체) 뒤
app.use('/api/admin', require('./routes/admin')); // 메뉴 권한은 라우터 안에서

// /api/test 경로 추가
app.get('/api/test', (req, res) => {
    console.log('Received a request on /api/test');
    res.send('This is a test endpoint');
});

// 서버 실행
app.listen(port, () => {
    console.log(`Server running on  port ${port}`);
});
