const { can } = require('../utils/permissions');

// 메뉴별 권한 검사 — requireAuth가 채운 req.perms 기준. level 생략 시 읽기(GET·HEAD)는 보기, 그 밖은 수정
// 읽기인데 POST로 받는 요청(비밀번호 보기 등)은 라우트에서 level 'view'를 명시
const levelOf = (req, level) => level || (req.method === 'GET' || req.method === 'HEAD' ? 'view' : 'edit');

const requireAnyMenu = (keys, level) => (req, res, next) => {
    if (keys.some(k => can(req.perms, k, levelOf(req, level)))) return next();
    res.status(403).json({ error: 'No permission', menu: keys[0] });
};
const requireMenu = (key, level) => requireAnyMenu([key], level);

module.exports = { requireMenu, requireAnyMenu };
