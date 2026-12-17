const express = require('express');
const multer = require('multer');
const ctrl = require('../controllers/publicHomepageController');
const router = express.Router();

// 문의 첨부 — 메모리로 받아 내용 검사 후 저장(컨트롤러). 크기·개수 초과는 여기서 400
// defParamCharset: 한글 파일 이름을 UTF-8로 읽음(기본 latin1이면 깨짐)
const upload = multer({ storage: multer.memoryStorage(), defParamCharset: 'utf8', limits: { fileSize: 10 * 1024 * 1024, files: 3, fields: 20, fieldSize: 64 * 1024 } });
const attachments = (req, res, next) =>
    upload.array('files', 3)(req, res, error => (error ? res.status(400).json({ error: 'Invalid file' }) : next()));

// /api/public/homepage/* — 로그인 없음 (requireAuth의 PUBLIC_PREFIXES '/public/')
router.get('/posts/:board', ctrl.listPosts);
router.get('/posts/:board/:id', ctrl.getPost);
router.post('/posts/:board/:id/view', ctrl.addView);
router.get('/posts/:board/:id/files/:fileId', ctrl.getPostFile);
router.get('/faqs', ctrl.listFaqs);
router.get('/popups', ctrl.listPopups);
router.get('/pages/:slug', ctrl.getPage);
router.get('/pages/:slug/versions', ctrl.listPageVersions);
router.get('/pages/:slug/versions/:id', ctrl.getPageVersion);
router.get('/files/:id', ctrl.getFile);
router.get('/site', require('../controllers/siteSettingController').publicSite); // 회사 정보·검색 문구(사이트 설정)
router.post('/inquiries/:kind', attachments, ctrl.createInquiry);
// 개선안 리포트 신청(파일 없음 — 글자 칸만, 점검 요약 check 포함)
router.get('/reports/view/:token', require('../controllers/reportController').publicView); // 개선안 리포트 고객 보기(linkbe.kr/report/<토큰>)
router.post('/reports',(req, res, next) => upload.none()(req, res, error => (error ? res.status(400).json({ error: 'Invalid field' }) : next())), require('../controllers/reportController').create);

// 채용 — 모집 중 공고·지원(이력서 resume 1개 필수 + files 최대 2개, 각 10MB)
const recruit = require('../controllers/publicRecruitController');
const applyFiles = (req, res, next) =>
    upload.fields([
        { name: 'resume', maxCount: 1 },
        { name: 'files', maxCount: 2 },
    ])(req, res, error => (error ? res.status(400).json({ error: 'Invalid file' }) : next()));
router.get('/jobs', recruit.listJobs);
router.get('/jobs/:id', recruit.getJob);
router.post('/jobs/:id/apply', applyFiles, recruit.apply);
router.post('/talent-pool', applyFiles, recruit.talentPool);

module.exports = router;
