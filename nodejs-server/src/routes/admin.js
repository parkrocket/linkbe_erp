const express = require('express');
const admin = require('../controllers/adminController');
const secretKey = require('../controllers/adminSecretKeyController');
const blockedIp = require('../controllers/adminBlockedIpController');
const router = express.Router();

// /api/admin/* — index.js에서 requireAuth(/api 전체) 뒤에 requireAdmin과 함께 연결
router.get('/users', admin.listUsers);
router.get('/summary', admin.summary);
router.get('/anniversaries', admin.anniversaries);
router.get('/users/:mbNo', admin.getUser);
router.post('/users/:mbNo/profile', admin.updateProfile);
router.post('/users/:mbNo/status', admin.changeStatus);
router.post('/users/:mbNo/role', admin.changeRole);
router.post('/users/:mbNo/permission', admin.changePermission);
router.delete('/users/:mbNo', admin.deleteApplicant);
router.get('/blocked-ips', blockedIp.list);
router.post('/blocked-ips', blockedIp.add);
router.delete('/blocked-ips/:id', blockedIp.remove);
router.get('/balances', admin.listBalances);
router.post('/balances', admin.adjustBalances);
router.get('/balances/:mbNo/logs', admin.balanceLogs);
router.get('/leaves', admin.listLeaves);
router.post('/leaves/:id/cancel', admin.cancelLeave);
router.get('/org', admin.orgList);
router.post('/org/:kind', admin.orgCreate);
router.post('/org/:kind/:id', admin.orgRename);
router.post('/org/:kind/:id/move', admin.orgMove);
router.delete('/org/:kind/:id', admin.orgDelete);
router.post('/client-secret-key/reveal', secretKey.reveal);

// 사이트 설정(회사 정보·검색 노출) — 관리자만(이 라우터는 requireAdmin 뒤)
const siteSetting = require('../controllers/siteSettingController');
router.get('/site-settings', siteSetting.get);
router.post('/site-settings', siteSetting.save);
// 로그인 보호(실패 자동 차단·새 기기 알림) 설정
const loginProtect = require('../controllers/loginProtectController');
router.get('/login-protect', loginProtect.get);
router.post('/login-protect', loginProtect.save);
// 연동 상태·연결 테스트(비밀값은 내보내지 않음)
const integrations = require('../controllers/integrationsController');
router.get('/integrations', integrations.status);
router.post('/integrations/:name/test', integrations.test);

module.exports = router;
