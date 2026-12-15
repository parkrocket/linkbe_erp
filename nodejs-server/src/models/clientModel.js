const pool = require('../config/dbPromise');
const { ctx } = require('../utils/requestContext'); // 기록의 접속 위치(IP·브라우저)

// 거래처 접속정보(wk_client·wk_client_credential·wk_file·wk_credential_log) — 값은 바인딩.
// wk_client_credential에는 cp_id가 없으므로 항목·첨부·기록은 언제나 cp_id로 확인한 업체(client_id) 범위에서만 다룸:
// 읽기는 wk_client와 cp_id로 JOIN, 쓰기는 트랜잭션 첫 SQL로 업체를 cp_id로 잠근 뒤(withClient) 진행.
// 비밀번호·메모·예전 메모는 암호문(secret_enc·memo_enc·legacy_memo_enc)만 다루고, 목록에는 여부만 내보냄
const Client = {};
const Credential = {};
const ClientFile = {};
const CredentialLog = {};

const escapeLike = q => q.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
const KST = col => `DATE_FORMAT(CONVERT_TZ(${col}, @@session.time_zone, '+09:00'), '%Y-%m-%d %H:%i:%s')`;
const OWNER = "cp_id = ? AND owner_type = 'client' AND owner_id = ?";
const MAX_FILES = 20;

// 기록 한 줄 — db는 트랜잭션 연결(쓰기와 함께) 또는 null(pool: 보기·복사·내려받기)
CredentialLog.insert = (db, { cpId, clientId, credentialId = null, fileId = null, target, action, actor }) =>
    (db || pool).query(
        'INSERT INTO wk_credential_log (cp_id, client_id, credential_id, file_id, target, action, actor_no, actor_name, ip, ua) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [cpId, clientId, credentialId, fileId, target, action, actor.no, actor.name, ctx().ip, ctx().ua], // 접속 위치(변경 기록)
    );

// 최근 30건 — 지운 항목은 이름 없음(NULL)
CredentialLog.recent = async (cpId, clientId) => {
    const [rows] = await pool.query(
        `SELECT l.action, l.target, cr.label AS credential_label, l.actor_name, ${KST('l.created_at')} AS created_at
         FROM wk_credential_log l LEFT JOIN wk_client_credential cr ON cr.id = l.credential_id AND cr.client_id = l.client_id
         WHERE l.cp_id = ? AND l.client_id = ? ORDER BY l.id DESC LIMIT 30`,
        [cpId, clientId],
    );
    return rows;
};

// 트랜잭션: 업체를 cp_id로 잠근 뒤 fn(conn). 업체가 없거나(다른 회사 포함) fn이 null이면 롤백하고 null
const withClient = async (cpId, clientId, fn) => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [rows] = await conn.query('SELECT id FROM wk_client WHERE cp_id = ? AND id = ? FOR UPDATE', [cpId, clientId]);
        const out = rows.length ? await fn(conn) : null;
        await (out === null ? conn.rollback() : conn.commit());
        return out;
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

// ---- 업체 ----

// q: 업체명·항목 이름·주소·아이디·첨부 이름(평문 칸), memoIds: 항목 메모(암호문)가 맞은 업체 id — 컨트롤러가 풀어서 찾음
Client.list = async (cpId, { q, kind, memoIds = [] } = {}) => {
    const conds = ['c.cp_id = ?'];
    const params = [cpId];
    if (kind) (conds.push('c.kind = ?'), params.push(kind));
    if (q) {
        const like = `%${escapeLike(q)}%`;
        conds.push(`(c.name LIKE ?
            OR EXISTS (SELECT 1 FROM wk_client_credential cr WHERE cr.client_id = c.id AND (cr.label LIKE ? OR cr.url LIKE ? OR cr.login_id LIKE ?
                OR cr.admin_url LIKE ? OR cr.admin_id LIKE ? OR cr.db_host LIKE ? OR cr.db_name LIKE ? OR cr.db_id LIKE ?))
            OR EXISTS (SELECT 1 FROM wk_file f WHERE f.cp_id = c.cp_id AND f.owner_type = 'client' AND f.owner_id = c.id AND f.original_name LIKE ?)${memoIds.length ? ' OR c.id IN (?)' : ''})`);
        params.push(...Array(10).fill(like));
        if (memoIds.length) params.push(memoIds);
    }
    const [rows] = await pool.query(
        `SELECT c.id, c.kind, c.name, c.starred, c.legacy_memo_enc IS NOT NULL AS has_legacy_memo, ${KST('c.updated_at')} AS updated_at,
         (SELECT COUNT(*) FROM wk_client_credential cr WHERE cr.client_id = c.id) AS credential_count,
         (SELECT COUNT(*) FROM wk_file f WHERE f.cp_id = c.cp_id AND f.owner_type = 'client' AND f.owner_id = c.id) AS file_count
         FROM wk_client c WHERE ${conds.join(' AND ')} ORDER BY c.starred DESC, c.name, c.id`, // 별표한 업체가 위로
        params,
    );
    return rows;
};

// 상세용 — legacy_memo_enc(암호문)는 읽을 수 있는지 확인용으로만, memo_enc(업체 메모)는 컨트롤러가 풀어 상세에 바로 표시
Client.find = async (cpId, id) => {
    const [rows] = await pool.query('SELECT id, kind, name, legacy_memo_enc, memo_enc FROM wk_client WHERE cp_id = ? AND id = ?', [cpId, id]);
    return rows[0];
};

Client.create = async (cpId, value, actor) => {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [result] = await conn.query('INSERT INTO wk_client (cp_id, kind, name) VALUES (?, ?, ?)', [cpId, value.kind, value.name]);
        await CredentialLog.insert(conn, { cpId, clientId: result.insertId, target: 'client', action: 'create', actor });
        await conn.commit();
        return result.insertId;
    } catch (error) {
        await conn.rollback();
        throw error;
    } finally {
        conn.release();
    }
};

Client.update = (cpId, id, value, actor) =>
    withClient(cpId, id, async conn => {
        await conn.query('UPDATE wk_client SET kind = ?, name = ? WHERE cp_id = ? AND id = ?', [value.kind, value.name, cpId, id]);
        await CredentialLog.insert(conn, { cpId, clientId: id, target: 'client', action: 'update', actor });
        return true;
    });

// 목록 검색용 — 회사 전체 업체 메모 암호문(평문은 컨트롤러 메모리에서만)
Client.memosOf = async cpId => {
    const [rows] = await pool.query('SELECT id AS client_id, memo_enc FROM wk_client WHERE cp_id = ? AND memo_enc IS NOT NULL', [cpId]);
    return rows;
};

// 업체 메모 — memoEnc는 컨트롤러가 암호화한 값(null = 지움). 반환: true | null(업체 없음)
// ponytail: 두 사람이 동시에 고치면 나중 저장이 덮어씀(짧은 메모·소수 사용자) — 문제가 되면 updated_at 비교 409 추가
Client.setMemo = (cpId, id, memoEnc, actor) =>
    withClient(cpId, id, async conn => {
        await conn.query('UPDATE wk_client SET memo_enc = ? WHERE cp_id = ? AND id = ?', [memoEnc, cpId, id]);
        await CredentialLog.insert(conn, { cpId, clientId: id, target: 'memo', action: 'update', actor });
        return true;
    });

// 별표(회사 공용 — 목록 위로). 내용 변경이 아니라 수정 시각은 그대로, 기록도 남기지 않음. 반환: true | null(업체 없음)
Client.setStar = (cpId, id, starred) =>
    withClient(cpId, id, async conn => {
        await conn.query('UPDATE wk_client SET starred = ?, updated_at = updated_at WHERE cp_id = ? AND id = ?', [starred ? 1 : 0, cpId, id]);
        return true;
    });

// 항목·첨부 행까지 삭제(기록은 남김). 반환: 지울 저장 파일 이름 목록(커밋 뒤 컨트롤러가 디스크에서 지움) | null
Client.remove = (cpId, id, actor) =>
    withClient(cpId, id, async conn => {
        const [files] = await conn.query(`SELECT stored_name FROM wk_file WHERE ${OWNER}`, [cpId, id]);
        await conn.query('DELETE FROM wk_client_credential WHERE client_id = ?', [id]);
        await conn.query(`DELETE FROM wk_file WHERE ${OWNER}`, [cpId, id]);
        await conn.query('DELETE FROM wk_client WHERE cp_id = ? AND id = ?', [cpId, id]);
        await CredentialLog.insert(conn, { cpId, clientId: id, target: 'client', action: 'delete', actor });
        return files.map(f => f.stored_name);
    });

// ---- 접속정보 항목 ----

const CRED_JOIN = 'FROM wk_client_credential cr JOIN wk_client c ON c.id = cr.client_id AND c.cp_id = ?';

Credential.list = async (cpId, clientId) => {
    const [rows] = await pool.query(
        `SELECT cr.id, cr.kind, cr.label, cr.url, cr.login_id, cr.secret_enc IS NOT NULL AS has_secret, cr.memo_enc IS NOT NULL AS has_memo, cr.memo_enc, cr.sort,
         cr.port, cr.admin_url, cr.admin_id, cr.admin_secret_enc IS NOT NULL AS has_admin_secret, cr.db_host, cr.db_name, cr.db_id, cr.db_secret_enc IS NOT NULL AS has_db_secret,
         ${KST('cr.updated_at')} AS updated_at ${CRED_JOIN} WHERE cr.client_id = ? ORDER BY cr.sort, cr.id`,
        [cpId, clientId],
    );
    return rows;
};

// 목록 검색용 — 회사 전체 항목 메모 암호문(평문은 컨트롤러 메모리에서만)
Credential.memosOf = async cpId => {
    const [rows] = await pool.query(`SELECT cr.client_id, cr.memo_enc ${CRED_JOIN} WHERE cr.memo_enc IS NOT NULL`, [cpId]);
    return rows;
};

// 호스팅 세트 칸(kind 'site') — 다른 종류는 빈 값·null(검사에서 비움)
const SITE_COLS = ['port', 'admin_url', 'admin_id', 'admin_secret_enc', 'db_host', 'db_name', 'db_id', 'db_secret_enc'];
const siteParams = v => [v.port ?? null, v.adminUrl ?? '', v.adminId ?? '', v.adminSecretEnc ?? null, v.dbHost ?? '', v.dbName ?? '', v.dbId ?? '', v.dbSecretEnc ?? null];

// 보기·복사용 암호문
Credential.findEnc = async (cpId, clientId, id) => {
    const [rows] = await pool.query(`SELECT cr.id, cr.label, cr.secret_enc, cr.memo_enc, cr.admin_secret_enc, cr.db_secret_enc ${CRED_JOIN} WHERE cr.client_id = ? AND cr.id = ?`, [
        cpId,
        clientId,
        id,
    ]);
    return rows[0];
};

// value.secretEnc·memoEnc는 컨트롤러가 암호화한 값(null = 없음). 반환: 새 id | null(업체 없음)
Credential.create = (cpId, clientId, value, actor) =>
    withClient(cpId, clientId, async conn => {
        const [[row]] = await conn.query('SELECT COALESCE(MAX(sort), -1) + 1 AS next FROM wk_client_credential WHERE client_id = ?', [clientId]);
        const [result] = await conn.query(
            `INSERT INTO wk_client_credential (client_id, kind, label, url, login_id, secret_enc, memo_enc, sort, ${SITE_COLS.join(', ')})
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ${SITE_COLS.map(() => '?').join(', ')})`,
            [clientId, value.kind, value.label, value.url, value.loginId, value.secretEnc, value.memoEnc, row ? row.next : 0, ...siteParams(value)],
        );
        await CredentialLog.insert(conn, { cpId, clientId, credentialId: result.insertId, target: 'credential', action: 'create', actor });
        return result.insertId;
    });

// secretEnc·memoEnc가 undefined면 그 칸은 그대로. 반환: true | null(업체 없음 또는 다른 업체의 항목)
Credential.update = (cpId, clientId, id, value, actor) =>
    withClient(cpId, clientId, async conn => {
        const sets = ['kind = ?', 'label = ?', 'url = ?', 'login_id = ?', 'port = ?', 'admin_url = ?', 'admin_id = ?', 'db_host = ?', 'db_name = ?', 'db_id = ?'];
        const [port, adminUrl, adminId, , dbHost, dbName, dbId] = siteParams(value);
        const params = [value.kind, value.label, value.url, value.loginId, port, adminUrl, adminId, dbHost, dbName, dbId];
        for (const [col, v] of [['secret_enc', value.secretEnc], ['memo_enc', value.memoEnc], ['admin_secret_enc', value.adminSecretEnc], ['db_secret_enc', value.dbSecretEnc]]) {
            if (v !== undefined) (sets.push(`${col} = ?`), params.push(v));
        }
        const [result] = await conn.query(`UPDATE wk_client_credential SET ${sets.join(', ')} WHERE client_id = ? AND id = ?`, [...params, clientId, id]);
        if (result.affectedRows === 0) return null;
        await CredentialLog.insert(conn, { cpId, clientId, credentialId: id, target: 'credential', action: 'update', actor });
        return true;
    });

Credential.remove = (cpId, clientId, id, actor) =>
    withClient(cpId, clientId, async conn => {
        const [result] = await conn.query('DELETE FROM wk_client_credential WHERE client_id = ? AND id = ?', [clientId, id]);
        if (result.affectedRows === 0) return null;
        await CredentialLog.insert(conn, { cpId, clientId, credentialId: id, target: 'credential', action: 'delete', actor });
        return true;
    });

// ---- 첨부 (wk_file owner_type 'client') ----

ClientFile.list = async (cpId, clientId) => {
    const [rows] = await pool.query(`SELECT id, original_name, size, ${KST('created_at')} AS created_at FROM wk_file WHERE ${OWNER} ORDER BY id`, [cpId, clientId]);
    return rows;
};

ClientFile.find = async (cpId, clientId, id) => {
    const [rows] = await pool.query(`SELECT id, original_name, stored_name, mime, size FROM wk_file WHERE ${OWNER} AND id = ?`, [cpId, clientId, id]);
    return rows[0];
};

// 반환: 새 id | 'missing'(업체 없음) | 'too_many'(업체당 20개)
ClientFile.create = async (cpId, clientId, stored, actor) => {
    const out = await withClient(cpId, clientId, async conn => {
        const [[count]] = await conn.query(`SELECT COUNT(*) AS n FROM wk_file WHERE ${OWNER}`, [cpId, clientId]);
        if (Number(count.n) >= MAX_FILES) return 'too_many';
        const [result] = await conn.query(
            "INSERT INTO wk_file (cp_id, owner_type, owner_id, original_name, stored_name, mime, size, created_by) VALUES (?, 'client', ?, ?, ?, ?, ?, ?)",
            [cpId, clientId, stored.originalName, stored.storedName, stored.mime, stored.size, actor.no],
        );
        await CredentialLog.insert(conn, { cpId, clientId, fileId: result.insertId, target: 'file', action: 'create', actor });
        return result.insertId;
    });
    return out === null ? 'missing' : out;
};

// 반환: 지울 저장 파일 이름 | null(업체 없음 또는 다른 업체의 파일)
ClientFile.remove = (cpId, clientId, id, actor) =>
    withClient(cpId, clientId, async conn => {
        const [rows] = await conn.query(`SELECT stored_name FROM wk_file WHERE ${OWNER} AND id = ?`, [cpId, clientId, id]);
        if (!rows.length) return null;
        await conn.query(`DELETE FROM wk_file WHERE ${OWNER} AND id = ?`, [cpId, clientId, id]);
        await CredentialLog.insert(conn, { cpId, clientId, fileId: id, target: 'file', action: 'delete', actor });
        return rows[0].stored_name;
    });

module.exports = { Client, Credential, ClientFile, CredentialLog };
