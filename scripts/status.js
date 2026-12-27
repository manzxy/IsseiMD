#!/usr/bin/env node
/**
 * STATUS — cek kondisi koneksi WhatsApp tanpa menyentuh sesi.
 *
 * Script ini READ-ONLY: tidak membuat, tidak mengubah, tidak menghapus file sesi.
 * Aman dijalankan kapan pun, termasuk saat bot sedang mati.
 *
 * Pemakaian:
 *   node scripts/status.js
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
process.chdir(root);

const config = require('../config');
require('../src/lib/core/configDefaults').apply(config);
const { readSessionState } = require('../src/lib/wa/sessionState');

const sessionId = config.sessionName || 'session';
const dbDir = path.join(root, 'session_zapo');
const dbPath = path.join(dbDir, `${sessionId}.sqlite`);

const ok = (s) => `  ✔ ${s}`;
const bad = (s) => `  ✘ ${s}`;
const info = (s) => `  · ${s}`;

function fileState() {
    if (!fs.existsSync(dbPath)) return { exists: false, files: [] };
    const files = fs.readdirSync(dbDir).filter((n) => n.startsWith(sessionId + '.sqlite'));
    return { exists: true, files };
}

function pm2State() {
    try {
        const { execSync } = require('node:child_process');
        const out = execSync('pm2 jlist', { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] });
        const list = JSON.parse(out);
        const app = list.find((p) => p.name === 'IsseiMD');
        if (!app) return { registered: false };
        return {
            registered: true,
            status: app.pm2_env?.status,
            restarts: app.pm2_env?.restart_time,
            pid: app.pid,
        };
    } catch {
        return { registered: null };
    }
}

function portOpen() {
    try {
        const { execSync } = require('node:child_process');
        const out = execSync('ss -tln 2>/dev/null | grep :3000', { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] });
        return out.trim().length > 0;
    } catch {
        return false;
    }
}

console.log('');
console.log('  STATUS KONEKSI WHATSAPP — IsseiMD');
console.log('  ' + '─'.repeat(46));
console.log('');

// 1. File sesi
const f = fileState();
console.log('  FILE SESI');
if (!f.exists) {
    console.log(bad('session_zapo/' + sessionId + '.sqlite tidak ada'));
    console.log(info('Artinya: belum pernah pairing, atau sesi sudah dihapus.'));
} else {
    console.log(ok('file ada: ' + f.files.join(', ')));
}

// 2. Kredensial
const cred = readSessionState(dbPath);
console.log('');
console.log('  KREDENSIAL');
if (!cred.exists) {
    console.log(bad('file sesi belum ada'));
} else if (!cred.authenticated) {
    console.log(bad(cred.reason.toUpperCase()));
    console.log(info('File .sqlite hanya kerangka. Tidak ada perangkat tertaut.'));
} else {
    console.log(ok('sesi terautentikasi'));
    if (cred.meJid) console.log(info('nomor  : ' + cred.meJid));
    if (cred.displayName) console.log(info('nama   : ' + cred.displayName));
}

// 3. Proses & port
console.log('');
console.log('  PROSES');
const pm = pm2State();
if (pm.registered === false) {
    console.log(info('IsseiMD tidak terdaftar di PM2'));
} else if (pm.registered === null) {
    console.log(info('status PM2 tidak terbaca'));
} else {
    console.log(info(`PM2: ${pm.status} (restart: ${pm.restarts}, pid: ${pm.pid || '-'})`));
}
console.log(portOpen() ? ok('port 3000 listening') : info('port 3000 kosong'));

// 4. Kesimpulan
console.log('');
console.log('  KESIMPULAN');
const adaKredensial = cred.authenticated;
const jalan = pm.status === 'online';

if (!adaKredensial && !jalan) {
    console.log(ok('TIDAK ADA KONEKSI. Bot mati dan belum pernah pairing.'));
    console.log(info('Kalau WhatsApp masih menampilkan perangkat tertaut,'));
    console.log(info('hapus manual dari HP: WhatsApp › Perangkat Tertaut.'));
} else if (adaKredensial && !jalan) {
    console.log(info('Sesi tersimpan tapi bot mati. Nyalakan untuk menyambung.'));
} else if (!adaKredensial && jalan) {
    console.log(info('Bot jalan tapi belum pairing — sedang menunggu kode pairing.'));
} else {
    console.log(ok('Bot jalan dan sesi terautentikasi.'));
}
console.log('');
