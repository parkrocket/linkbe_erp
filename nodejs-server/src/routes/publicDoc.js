const express = require('express');
const crypto = require('crypto');
const ContractSend = require('../models/contractSendModel');
const { sanitizeDocTemplate, sanitizeDocCss } = require('../utils/sanitizeDoc');

// /api/public/doc/:token — 고객에게 보낸 견적·계약서 보기 링크(로그인 없음, requireAuth의 '/public/' 예외)
// 토큰은 해시로 찾음, 끊었거나 30일 지나면 404. 저장 때 정제했지만 내보낼 때도 한 번 더(직접 INSERT 대비). 캐시·검색 노출 안 함
const router = express.Router();

router.get('/:token', async (req, res) => {
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex');
    const token = String(req.params.token || '');
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return res.status(404).json({ error: 'Not found' });
    try {
        const doc = await ContractSend.openByToken(crypto.createHash('sha256').update(token).digest('hex'));
        if (!doc) return res.status(404).json({ error: 'Not found' });
        res.json({ doc: { kind: doc.kind, title: doc.doc_title, css: sanitizeDocCss(doc.doc_css), html: sanitizeDocTemplate(doc.doc_html), expiresAt: doc.expires_at } });
    } catch (error) {
        console.error('public doc error:', error.message);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
