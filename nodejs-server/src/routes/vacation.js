const express = require('express');
const router = express.Router();
const vacationController = require('../controllers/vacationController');

router.post('/list', vacationController.list);
router.get('/team', vacationController.team);
router.get('/summary', vacationController.summary);
router.get('/history', vacationController.history);
router.post('/vcaWeeklyStatus', vacationController.vcaWeeklyStatus);
router.post('/cancel', vacationController.cancel);

module.exports = router;
