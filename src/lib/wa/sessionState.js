/**
 * SESSION STATE — cek apakah sesi WhatsApp sudah pernah pairing.
 *
 * Read-only: tidak membuat, mengubah, atau menghapus file sesi.
 * Dipakai index.js untuk memutuskan perlu menanyakan mode login atau tidak.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

/** Field yang hanya terisi setelah pairing berhasil. */
const AUTH_FIELDS = ['me_jid', 'me_lid', 'companion_enc_static', 'server_static_key'];

/**
 * @param {string} dbPath path ke session_zapo/<id>.sqlite
 * @returns {{exists:boolean, authenticated:boolean, meJid:string|null, displayName:string|null, reason:string}}
 */
function readSessionState(dbPath) {
    if (!fs.existsSync(dbPath)) {
        return { exists: false, authenticated: false, meJid: null, displayName: null, reason: 'file sesi belum ada' };
    }

    let db;
    try {
        const { DatabaseSync } = require('node:sqlite');
        db = new DatabaseSync(dbPath, { readOnly: true });

        const hasTable = db
            .prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name='auth_credentials'")
            .get();
        if (!hasTable || !hasTable.n) {
            return { exists: true, authenticated: false, meJid: null, displayName: null, reason: 'tabel auth_credentials tidak ada' };
        }

        const row = db.prepare(
            `SELECT me_display_name, ${AUTH_FIELDS.join(', ')} FROM auth_credentials LIMIT 1`
        ).get();

        if (!row) {
            return { exists: true, authenticated: false, meJid: null, displayName: null, reason: 'auth_credentials kosong' };
        }

        const terisi = AUTH_FIELDS.filter((k) => row[k] !== null && row[k] !== undefined);
        if (!terisi.length) {
            return { exists: true, authenticated: false, meJid: null, displayName: null, reason: 'kredensial WhatsApp kosong (belum pernah pairing)' };
        }

        return {
            exists: true,
            authenticated: true,
            meJid: row.me_jid ? String(row.me_jid).split('@')[0].split(':')[0] : null,
            displayName: row.me_display_name || null,
            reason: 'sesi terautentikasi',
        };
    } catch (err) {
        return { exists: true, authenticated: false, meJid: null, displayName: null, reason: `gagal membaca sesi: ${err.message}` };
    } finally {
        try { db?.close(); } catch {}
    }
}

module.exports = { readSessionState, AUTH_FIELDS };
