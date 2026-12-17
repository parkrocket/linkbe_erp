const express = require('express');
const ctrl = require('../controllers/reportController');
const router = express.Router();

// /api/admin/reports/* — 개선안 리포트(시안 15-4·15-5). index.js에서 requireAuth + 문의 메뉴 권한(requireMenu('inquiries')) 뒤
router.get('/', ctrl.list);
router.get('/summary', ctrl.summary);
router.get('/assignees', ctrl.listAssignees);
router.get('/:id', ctrl.get);
router.post('/:id', ctrl.update);
router.post('/:id/diagnose', ctrl.diagnose);
router.post('/:id/preview', ctrl.preview);
router.post('/:id/send', ctrl.send);

module.exports = router;
