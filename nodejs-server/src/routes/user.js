const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');

router.post('/login', userController.login);
// 2단계 인증(Slack DM 번호) — 로그인 전이라 공개 경로(requireAuth PUBLIC_PATHS)
router.post('/login/verify', userController.verifyTwoFactor);
router.post('/login/resend', userController.resendTwoFactor);

router.post('/register', userController.register);

router.post('/auth', userController.auth);

router.post('/logout', userController.logout);

router.post('/refresh', userController.refresh);

// 마이페이지 — requireAuth 통과한 본인만 (PUBLIC_PATHS 아님)
const me = require('../controllers/meController');
router.get('/me', me.get);
router.get('/me/security', me.security);
router.post('/me/profile', me.updateProfile);
router.post('/me/password', me.changePassword);

module.exports = router;
