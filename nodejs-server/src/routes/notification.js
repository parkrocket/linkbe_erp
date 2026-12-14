// 웹 알림 API — requireAuth(/api 전체) 뒤
const express = require('express');
const ctrl = require('../controllers/notificationController');

const router = express.Router();
router.get('/', ctrl.list);
router.get('/unread-count', ctrl.unreadCount);
router.post('/read-all', ctrl.readAll);
router.post('/:id/read', ctrl.read);

module.exports = router;
