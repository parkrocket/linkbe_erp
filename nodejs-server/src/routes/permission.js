const express = require('express');
const ctrl = require('../controllers/permissionController');

// 계정·권한 관리 — index.js에서 /api/admin/permissions에 requireAdmin(최고 관리자)과 함께 연결
const admin = express.Router();
admin.get('/users', ctrl.listAccounts);
admin.get('/users/:mbNo', ctrl.getAccount);
admin.post('/users/:mbNo', ctrl.saveAccount);
admin.get('/groups', ctrl.listGroups);
admin.post('/groups', ctrl.createGroup);
admin.post('/groups/:id', ctrl.updateGroup);
admin.delete('/groups/:id', ctrl.deleteGroup);

// 직원(로그인) — 권한 없음 화면: 그 메뉴를 주는 묶음 이름, 권한 요청
const member = express.Router();
member.get('/groups-for/:menu', ctrl.groupsFor);
member.post('/request', ctrl.request);

module.exports = { admin, member };
