#!/usr/bin/env node
/**
 * LOGOUT — putuskan perangkat dari WhatsApp secara permanen.
 *
 * Berbeda dari sekadar menghapus file sesi:
 *   - `client.logout()` mengirim IQ logout ke server WhatsApp, sehingga
 *     perangkat benar-benar hilang dari daftar "Perangkat Tertaut".
 *   - Setelah itu file sesi lokal dibersihkan.
 *
 * Setelah logout, bot TIDAK bisa jalan lagi tanpa pairing ulang.
 *
 * Pemakaian:
 *   node scripts/logout.js            # sesi utama (config.sessionName)
 *   node scripts/logout.js --yes      # tanpa konfirmasi
 *   node scripts/logout.js --keep     # putus perangkat, file sesi disimpan
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const root = path.resolve(__dirname, '..');
process.chdir(root);

const config = require('../config');
require('../src/lib/core/configDefaults').apply(config);
const { box } = require('../src/lib/core/logger');

const sessionId = config.sessionName || 'session';
const dbDir = path.join(root, 'session_zapo');
const dbPath = path.join(dbDir, `${sessionId}.sqlite`);

const args = process.argv.slice(2);
const skipConfirm = args.includes('--yes') || args.includes('-y');
const keepFiles = args.includes('--keep');

function line(text = '') { process.stdout.write(text + '\n'); }

async function confirm(question) {
    if (skipConfirm) return true;
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise((resolve) => rl.question(question, resolve));
    rl.close();
    return /^y(es)?$/i.test(answer.trim());
}

function removeSessionFiles() {
    const removed = [];
    if (!fs.existsSync(dbDir)) return removed;
    for (const name of fs.readdirSync(dbDir)) {
        if (!name.startsWith(sessionId + '.sqlite')) continue;
        const full = path.join(dbDir, name);
        try { fs.rmSync(full, { force: true }); removed.push(name); } catch (err) {
            line(`  ! gagal hapus ${name}: ${err.message}`);
        }
    }
    return removed;
}

(async () => {
    line('');
    box('◈ LOGOUT PERANGKAT', [
        ['Sesi', sessionId],
        ['File', `session_zapo/${sessionId}.sqlite`],
        ['Mode', keepFiles ? 'putus perangkat, file disimpan' : 'putus perangkat + hapus file'],
    ]);
    line('');

    if (!fs.existsSync(dbPath)) {
        line('  Tidak ada file sesi. Bot memang belum pernah login.');
        line('  Tidak ada yang perlu diputus.');
        line('');
        process.exit(0);
    }

    line('  Perangkat akan DIHAPUS dari WhatsApp. Bot tidak bisa jalan lagi');
    line('  tanpa pairing ulang dari nol.');
    line('');

    const ok = await confirm('  Lanjutkan? (y/N) ');
    if (!ok) {
        line('  Dibatalkan. Tidak ada yang diubah.');
        process.exit(0);
    }

    line('');
    line('  Menyambung ke WhatsApp untuk mengirim logout...');

    const { createZapoEngine } = require('../src/lib/wa/zapoEngine');

    let engine;
    let serverLogout = false;

    try {
        engine = await createZapoEngine({
            sessionId,
            dbDir,
            onQr: () => {},
            onPairing: () => {},
            onConnection: () => {},
        });

        await engine.connect();
        line('  Tersambung. Mengirim perintah logout ke server...');

        await engine.client.logout();
        serverLogout = true;
        line('  ✔ Server WhatsApp menerima logout. Perangkat sudah dilepas.');
    } catch (err) {
        line(`  ! Gagal logout lewat server: ${err?.message || err}`);
        line('  Sesi mungkin sudah tidak valid di sisi WhatsApp.');
        line('  File sesi tetap akan dibersihkan supaya bot tidak mencoba login lagi.');
    } finally {
        // Tunggu resource sqlite benar-benar dilepas sebelum file dihapus,
        // supaya tidak ada checkpoint WAL yang menulis ulang file setelahnya.
        try { await engine?.dispose?.(); } catch {}
        await new Promise((r) => setTimeout(r, 500));
    }

    if (!keepFiles) {
        line('');
        line('  Membersihkan file sesi lokal...');
        let removed = removeSessionFiles();
        // Sapu ulang: WAL/SHM bisa muncul lagi tepat setelah dispose.
        if (removed.length) {
            await new Promise((r) => setTimeout(r, 300));
            removed = removed.concat(removeSessionFiles());
        }
        if (removed.length) [...new Set(removed)].forEach((n) => line(`    - dihapus: ${n}`));
        else line('    (tidak ada file yang terhapus)');

        // Verifikasi: tidak boleh ada sisa file sesi.
        const left = fs.existsSync(dbDir)
            ? fs.readdirSync(dbDir).filter((n) => n.startsWith(sessionId + '.sqlite'))
            : [];
        line(left.length
            ? `    ! MASIH ADA: ${left.join(', ')}`
            : '    ✔ folder sesi bersih');
    }

    line('');
    box('◈ SELESAI', [
        ['Logout server', serverLogout ? 'BERHASIL' : 'tidak terkonfirmasi'],
        ['File sesi', keepFiles ? 'disimpan' : 'dibersihkan'],
        ['Langkah lanjut', 'jalankan ulang bot lalu pairing dari nol'],
    ]);
    line('');
    process.exit(0);
})().catch((err) => {
    line('');
    line('  GAGAL: ' + (err?.message || err));
    process.exit(1);
});
