// 사이트 설정(hp_site_setting) — 키 하나에 JSON 값
const pool = require('../config/dbPromise');

const SiteSetting = {};

// { company, seo } — 깨진 JSON은 빈 값으로(사이트가 깨지지 않게)
SiteSetting.getAll = async () => {
    const [rows] = await pool.query("SELECT skey, value FROM hp_site_setting WHERE skey IN ('company', 'seo')");
    const out = { company: {}, seo: {} };
    for (const r of rows) {
        try {
            const v = JSON.parse(r.value);
            if (v && typeof v === 'object' && !Array.isArray(v)) out[r.skey] = v;
        } catch {
            console.error(`site setting ${r.skey}: 잘못된 JSON — 빈 값으로 씀`);
        }
    }
    return out;
};

SiteSetting.save = async (skey, value, by) => {
    await pool.query(
        'INSERT INTO hp_site_setting (skey, value, updated_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by)',
        [skey, JSON.stringify(value), by],
    );
};

// 공유 이미지로 쓸 수 있는 파일인지(공개 파일만 — 문의 첨부 같은 비공개 파일 id 거절)
SiteSetting.publicFileIds = async ids => {
    if (!ids.length) return [];
    const [rows] = await pool.query("SELECT id FROM hp_file WHERE id IN (?) AND visibility = 'public'", [ids]);
    return rows.map(r => r.id);
};

module.exports = SiteSetting;
