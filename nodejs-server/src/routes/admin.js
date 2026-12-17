const express = require('express');
const admin = require('../controllers/adminController');
const secretKey = require('../controllers/adminSecretKeyController');
const blockedIp = require('../controllers/adminBlockedIpController');
const router = express.Router();

// /api/admin/* — index.js에서 requireAuth(/api 전체) 뒤. 메뉴 권한(requireMenu: 읽기는 보기, 저장은 수정)은 경로마다
const { requireMenu, requireAnyMenu } = require('../middlewares/requireMenu');
const { requireAdmin } = require('../middlewares/requireAdmin');
const staff = requireAnyMenu(['members', 'pending']); // 직원 목록·상세 — 가입 승인 화면도 씀

router.get('/users', staff, admin.listUsers);
router.get('/summary', admin.summary); // 건수는 컨트롤러가 권한별로
router.get('/anniversaries', requireMenu('members'), admin.anniversaries);
router.get('/users/:mbNo', staff, admin.getUser);
router.post('/users/:mbNo/profile', requireMenu('members'), admin.updateProfile);
router.post('/users/:mbNo/status', requireAnyMenu(['members', 'pending'], 'edit'), admin.changeStatus); // 단계별 확인은 컨트롤러
router.delete('/users/:mbNo', requireMenu('pending'), admin.deleteApplicant);
router.use(['/blocked-ips', '/site-settings', '/report-settings', '/login-protect', '/integrations'], requireMenu('site'));
router.use('/balances', requireMenu('balances'));
router.use('/leaves', requireMenu('leaves'));
router.use('/org', requireMenu('org'));
router.get('/blocked-ips', blockedIp.list);
router.post('/blocked-ips', blockedIp.add);
router.delete('/blocked-ips/:id', blockedIp.remove);
router.get('/balances', admin.listBalances);
router.post('/balances', admin.adjustBalances);
router.get('/balances/:mbNo/logs', admin.balanceLogs);
router.get('/leaves', admin.listLeaves);
router.post('/leaves/:id/cancel', admin.cancelLeave);
router.post('/leaves/apply', admin.applyLeave);
router.get('/org', admin.orgList);
router.post('/org/:kind', admin.orgCreate);
router.post('/org/:kind/:id', admin.orgRename);
router.post('/org/:kind/:id/move', admin.orgMove);
router.delete('/org/:kind/:id', admin.orgDelete);
router.post('/client-secret-key/reveal', requireAdmin, secretKey.reveal); // 암호화 키 — 최고 관리자만
router.get('/audit', requireAdmin, require('../controllers/auditController').list); // 변경 기록 — 최고 관리자만

// 사이트 설정(회사 정보·검색 노출·로그인 보호·연동) — site 메뉴(위 router.use)
const siteSetting = require('../controllers/siteSettingController');
router.get('/site-settings', siteSetting.get);
router.post('/site-settings', siteSetting.save);
router.get('/report-settings', siteSetting.getReport); // 무료 점검 · 리포트
router.post('/report-settings', siteSetting.saveReport);
// 로그인 보호(실패 자동 차단·새 기기 알림) 설정
const loginProtect = require('../controllers/loginProtectController');
router.get('/login-protect', loginProtect.get);
router.post('/login-protect', loginProtect.save);
// 연동 상태·연결 테스트(비밀값은 내보내지 않음)
const integrations = require('../controllers/integrationsController');
router.get('/integrations', integrations.status);
router.post('/integrations/:name/test', integrations.test);

module.exports = router;
