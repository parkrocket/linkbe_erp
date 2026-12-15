// /api/admin/recruit/* — index.js에서 requireAuth + 채용 메뉴 권한(requireMenu) 뒤에 연결
const express = require('express');
const ctrl = require('../controllers/adminRecruitController');

const router = express.Router();
router.get('/summary', ctrl.summary);
router.get('/jobs', ctrl.listJobs);
router.post('/jobs', ctrl.saveJob);
router.post('/jobs/status', ctrl.setStatus); // :id보다 먼저
router.post('/jobs/order', ctrl.reorder);
router.get('/jobs/:id', ctrl.getJob);
router.post('/jobs/:id', ctrl.saveJob);
router.delete('/jobs/:id', ctrl.deleteJob);
router.get('/jobs/:id/applicants', ctrl.listApplicants);
router.get('/applicants/:id', ctrl.getApplicant);
router.post('/applicants/:id/stage', ctrl.moveStage);
router.post('/applicants/:id/memo', ctrl.saveMemo);
router.delete('/applicants/:id', ctrl.deleteApplicant);
router.get('/applicants/:id/files/:fileId', ctrl.downloadFile);

module.exports = router;
