const readline = require('readline');
const fs = require('fs');
const path = require('path');
const qrcode = require('qrcode-terminal');

const config = require('./config');
require('./lib/core/configDefaults').apply(config);
const db = require('./lib/data/database');
const keepAlive = require('./lib/core/keepAlive');
const webPanel = require('./lib/web/server');
const { attachRichHelpers } = require('./lib/wa/rich');
const { loadPlugins, watchPlugins, plugins, commandIndex, getPluginsByCategory } = require('./lib/bot/pluginLoader');
const { printBanner, printReady, logInfo, logSuccess, logWarn, logError, reasonName, box, C } = require('./lib/core/logger');
const { getCachedGroupMetadata, bindGroupCacheListeners } = require('./lib/core/jid');
const jadibot = require('./lib/bot/jadibotManager');
const payment = require('./lib/billing/payment');
const renewal = require('./lib/billing/renewal');
const rental = require('./lib/billing/rental');
const cleaner = require('./lib/bot/cleaner');
const animeUpdates = require('./lib/services/animeUpdates');
const githubUpdate = require('./lib/services/githubUpdate');
const prayerTimes = require('./lib/services/prayerTimes');
const roleplayReminder = require('./lib/roleplay/reminder');
const { handleIncomingMessage, bindEvents, getStoredMessage } = require('./handler/index');
const { numberOf } = require('./lib/core/utils');
const { createZapoEngine } = require('./lib/wa/zapoEngine');
const { FATAL_REASONS } = require('./lib/wa/zapoCompat');
const { readSessionState } = require('./lib/wa/sessionState');
const { acquireLock } = require('./lib/wa/sessionLock');

const args = process.argv.slice(2);
let isPairingMode = config.usePairingCode;
if (args.includes('--qr')) isPairingMode = false;
if (args.includes('--pairing')) isPairingMode = true;
// Mode dipilih manual lewat flag atau prompt; kalau tidak, ikut config.
let loginModeChosen = args.includes('--qr') || args.includes('--pairing');
// --login memaksa prompt muncul walau sesi sudah tertaut (mis. mau ganti nomor).
const forceLoginPrompt = args.includes('--login');

const sessionPath = path.join(__dirname, '..', 'session_zapo', `${config.sessionName || 'session'}.sqlite`);
let sessionLock = null;
try { sessionLock = acquireLock(sessionPath); }
catch (err) { logError('SESI', err.message); process.exit(1); }
process.on('exit', () => { try { sessionLock?.release(); } catch {} });
let sessionState = { authenticated: false, meJid: null };
let usingSavedSession = false;

let firstConnect = true;
let pairingCodePrinted = false;
let reconnectAttempts = 0;
let replacedAttempts = 0;
let shuttingDown = false;
let currentSock = null;

/* ───────────── Proteksi proses: error tak terduga tidak mematikan bot ───────────── */
process.on('uncaughtException', (err) => logError('UNCAUGHT', err));
process.on('unhandledRejection', (err) => logError('REJECTION', err instanceof Error ? err : new Error(String(err))));

async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logWarn('SHUTDOWN', `${signal} diterima, menyimpan data...`);
    try { await jadibot.shutdownAll(); payment.stop(); renewal.stop(); rental.stop(); cleaner.stop(); animeUpdates.stop(); githubUpdate.stop(); prayerTimes.stop(); roleplayReminder.stop(); } catch {}
    try { currentSock?.ws?.close(); } catch {}
    db.saveSync();
    keepAlive.stop();
    try { sessionLock?.release(); } catch {}
    process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

const question = (text) => new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(text, (ans) => { rl.close(); resolve(ans); });
});

/**
 * Tanya mau login pakai QR atau pairing code.
 * Hanya dipanggil bila belum ada sesi terautentikasi dan tidak ada flag --qr/--pairing.
 * Return true = pairing, false = QR.
 *
 * Bila sesi sudah ada (--login), menu menawarkan lanjut sesi atau pairing ulang.
 * Pairing ulang memindahkan file sesi lama ke folder cadangan dulu supaya
 * engine benar-benar memulai login dari nol.
 */
function backupSessionFiles() {
    const dir = path.dirname(sessionPath);
    const base = path.basename(sessionPath);
    const dest = path.join(dir, `backup-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    try {
        fs.mkdirSync(dest, { recursive: true });
        let moved = 0;
        for (const name of fs.readdirSync(dir)) {
            if (!name.startsWith(base)) continue;
            if (name.endsWith('.lock')) continue;          // kunci milik proses yang sedang jalan
            fs.renameSync(path.join(dir, name), path.join(dest, name));
            moved++;
        }
        logWarn('LOGIN', `${moved} file sesi lama dipindah ke ${path.relative(process.cwd(), dest)}`);
        logInfo('LOGIN', 'Perangkat lama tetap tampil di WhatsApp sampai dihapus manual dari HP.');
    } catch (err) {
        logError('LOGIN', err);
    }
    sessionState = readSessionState(sessionPath);
    usingSavedSession = false;
}

async function askLoginMode() {
    // Sesi sudah tertaut: tidak perlu tanya, langsung pakai sesi tersimpan.
    if (sessionState.authenticated && !forceLoginPrompt) {
        usingSavedSession = true;
        logInfo('LOGIN', `Sesi tersimpan ditemukan${sessionState.meJid ? ` (+${sessionState.meJid})` : ''} — langsung menyambung`);
        return isPairingMode;
    }

    // Tanpa TTY (PM2, docker, systemd) tidak bisa menunggu input.
    if (!process.stdin.isTTY) {
        usingSavedSession = sessionState.authenticated;
        logInfo('LOGIN', usingSavedSession
            ? 'Sesi tersimpan dipakai (tanpa TTY, tidak bisa memilih mode lain)'
            : `Belum ada sesi. Mode dari config: ${isPairingMode ? 'PAIRING CODE' : 'QR'}`);
        return isPairingMode;
    }

    const hasSession = sessionState.authenticated;
    box(hasSession ? '◈ SESI AKTIF' : '◈ PILIH MODE LOGIN', hasSession ? [
        ['Nomor', sessionState.meJid ? `+${sessionState.meJid}` : '-', C.ok],
        ['1', 'Lanjut dengan sesi ini (Enter)'],
        ['2', 'Pairing ulang · sesi lama dipindah ke cadangan'],
        ['3', 'QR ulang      · sesi lama dipindah ke cadangan'],
    ] : [
        ['1', 'Pairing Code · masukkan nomor WhatsApp'],
        ['2', 'QR Code      · scan dari HP'],
    ], hasSession ? C.ok : C.warn);
    console.log('');

    for (let attempt = 0; attempt < 3; attempt++) {
        const ans = String(await question(hasSession ? '  Pilih [1/2/3] (Enter = 1) › ' : '  Pilih [1/2] (Enter = 1) › ') || '').trim().toLowerCase();
        if (hasSession) {
            if (ans === '' || ans === '1' || ans === 's' || ans === 'sesi') { usingSavedSession = true; return isPairingMode; }
            if (ans === '2' || ans === 'p' || ans === 'pairing') { backupSessionFiles(); return true; }
            if (ans === '3' || ans === 'q' || ans === 'qr') { backupSessionFiles(); return false; }
        } else {
            if (ans === '' || ans === '1' || ans === 'p' || ans === 'pairing') return true;
            if (ans === '2' || ans === 'q' || ans === 'qr') return false;
        }
        console.log('  ⚠ Masukkan pilihan yang valid.');
    }

    if (hasSession) {
        logWarn('LOGIN', 'Tidak ada pilihan valid — memakai sesi tersimpan');
        usingSavedSession = true;
        return isPairingMode;
    }
    logWarn('LOGIN', 'Tidak ada pilihan valid — memakai Pairing Code');
    return true;
}

/**
 * Satu-satunya jalur koneksi: zapo-js. Menghasilkan `sock` ala Baileys lewat
 * facade agar seluruh handler & 100 plugin tetap memakai API yang sama.
 * Sesi dibaca dari session_zapo/<sessionId>.sqlite (lihat lib/zapoCompat migrator).
 */
async function startBotZapo() {
    // Satu timer reconnect saja. Bila `engine.connect()` GAGAL (bukan sekadar
    // putus), percobaan berikutnya tetap dijadwalkan — sebelumnya loop reconnect
    // berhenti diam-diam setelah satu kegagalan.
    let reconnectTimer = null;
    const scheduleReconnect = (delayMs, why) => {
        if (shuttingDown || reconnectTimer) return;
        logInfo('KONEKSI', `Menyambung ulang (${why}) dalam ${(delayMs / 1000).toFixed(1)} dtk...`);
        reconnectTimer = setTimeout(async () => {
            reconnectTimer = null;
            if (shuttingDown) return;
            try {
                await engine.connect();
            } catch (err) {
                logError('ZAPO', err);
                scheduleReconnect(Math.min(30000, 2000 * ++reconnectAttempts), 'percobaan gagal');
            }
        }, delayMs);
    };

    if (firstConnect) {
        const { WA_VERSION } = require('./lib/wa/zapoEngine');
        printBanner({
            waVersion: String(WA_VERSION || '').split('.').slice(0, 3).join('.'),
            pairing: isPairingMode,
            session: sessionState,
            usingSession: usingSavedSession,
        });
        // Info biasa, bukan peringatan: key yang belum ada di config.js memakai
        // nilai default. Ditampilkan hanya saat DEBUG untuk menjaga console bersih.
        if (config.__addedDefaults?.length && process.env.DEBUG_CONFIG === '1') {
            const keys = config.__addedDefaults.slice(0, 4).join(', ') + (config.__addedDefaults.length > 4 ? ` …+${config.__addedDefaults.length - 4}` : '');
            logInfo('CONFIG', `${config.__addedDefaults.length} key memakai default → ${keys}`);
        }
    }

    const engine = await createZapoEngine({
        sessionId: config.sessionName || 'main',
        dbDir: path.join(__dirname, '..', 'session_zapo'),
        getMessage: getStoredMessage,
        onQr: (qr) => {
            if (isPairingMode) return;
            qrcode.generate(qr, { small: true });
        },
        // Kode pairing SELALU dicetak oleh blok requestPairingCode di bawah
        // (supaya custom code ikut terpakai). Callback ini sengaja diam agar
        // tidak muncul dua kali di console.
        onPairing: () => {},
        onConnection: async (ev) => {
            const sock = engine?.sock;
            if (!sock || currentSock !== sock) return;
            if (ev.status === 'open') {
                reconnectAttempts = 0;
                replacedAttempts = 0;
                if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
                // Reset penanda "putus oleh connectionGuard" setelah socket baru siap.
                sock.__guardRestart = false;
                sock.__healing = false;
                const cats = Object.entries(getPluginsByCategory()).map(([name, list]) => ({ name, count: list.reduce((n, p) => n + p.commands.length, 0) }));
                printReady({
                    user: `${sock.user?.name || '-'} (+${numberOf(sock.user?.id)})`,
                    plugins: plugins.size, categories: cats, commands: commandIndex.size,
                    jadibots: jadibot.jadibotSessions.size, dbStats: db.summary()
                });
                if (firstConnect) {
                    firstConnect = false;
                    jadibot.restoreJadibots({ handleIncomingMessage }).catch((err) => logError('JADIBOT', err));
                }
                webPanel.bindBot({ sock, handleIncomingMessage });
                jadibot.setMainSock(sock);
                roleplayReminder.setSock(sock);
                roleplayReminder.start();
            } else if (ev.status === 'close') {
                if (shuttingDown) return;
                if (ev.isLogout || FATAL_REASONS.has(ev.reason)) {
                    logError('KONEKSI', ev.isLogout
                        ? 'Akun logout. Hapus session_zapo/<id>.sqlite lalu jalankan ulang untuk pairing.'
                        : `Koneksi ditutup permanen (${ev.reason}). Perlu pairing/penanganan manual.`);
                    try { db.saveSync(); } catch {}          // jangan kehilangan data terakhir
                    return process.exit(0);
                }
                // `stream_error_replaced` = ada koneksi lain memakai sesi yang sama
                // (biasanya proses lama yang belum mati saat restart). Sesi masih
                // aman, jadi sambung ulang saja — jangan minta pairing ulang.
                const replaced = ev.reason === 'stream_error_replaced';
                if (replaced && ++replacedAttempts > 5) {
                    logError('KONEKSI', 'Sesi terus dipakai koneksi lain. Hentikan instance bot lain, lalu restart.');
                    try { db.saveSync(); } catch {}
                    return process.exit(0);
                }
                // `client_disconnected` = socket ditutup oleh kode kita sendiri
                // (connectionGuard.heal memperbaiki media_conn yang keracunan).
                // Guard menandai socket dengan __guardRestart: putus itu HARUS
                // disambung ulang, beda dengan logout manual yang memang berhenti.
                if (ev.reason === 'client_disconnected' && !sock.__guardRestart) {
                    return scheduleReconnect(Math.min(30000, 2000 * ++reconnectAttempts), 'koneksi ditutup');
                }
                sock.__guardRestart = false;
                // Sesi perlu restart (515): sambung cepat, jangan tunggu backoff.
                if (ev.reason === 'stream_error_force_login') return scheduleReconnect(800, 'restart sesi');
                if (reconnectAttempts >= 5) {
                    logWarn('KONEKSI', `Sudah ${reconnectAttempts}x terputus. Bila terus berulang: pastikan tidak ada instance lain memakai sesi ini, atau pairing ulang (npm run login).`);
                }
                const delay = replaced
                    // Beri jeda makin lama bila koneksi lain terus menang, supaya
                    // dua instance tidak saling tendang tiap beberapa detik.
                    ? [3000, 10000, 30000, 60000, 120000][Math.min(replacedAttempts - 1, 4)]
                    : Math.min(30000, 2000 * ++reconnectAttempts);
                return scheduleReconnect(delay, replaced ? 'sesi dipakai koneksi lain' : String(ev.reason || 'terputus'));
            }
        },
    });

    const sock = engine.sock;
    currentSock = sock;
    attachRichHelpers(sock);
    bindGroupCacheListeners(sock);
    payment.setSock(sock);
    renewal.setSock(sock);
    rental.setSock(sock);
    animeUpdates.setSock(sock);
    githubUpdate.setSock(sock);
    prayerTimes.setSock(sock);
    bindEvents(sock, { isActive: () => currentSock === sock });

    // Link-code pairing harus diminta SAAT handshake berjalan.
    //
    // zapo memancarkan `auth_pairing_required` hanya pada sebagian alur; pada
    // alur normal server mengirim QR (`auth_qr`) lebih dulu. Kalau kita hanya
    // menunggu `auth_pairing_required`, bot akan diam tanpa kode sama sekali.
    // Jadi kedua event dipakai sebagai pemicu, sekali saja.
    if (isPairingMode && !usingSavedSession) {
        const num = String(config.pairingNumber || process.env.PAIRING_NUMBER || '').replace(/\D/g, '');
        // Custom code hanya sah bila 8 karakter dan bebas I/L/O/U (alfabet Crockford).
        const custom = String(config.customPairingCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const customCode = custom.length === 8 && !/[ILOU]/.test(custom) ? custom : '';

        if (!num) {
            logWarn('PAIRING', 'pairingNumber kosong — isi PAIRING_NUMBER atau config.pairingNumber');
        } else {
            let requested = false;
            const requestOnce = () => {
                if (requested) return;
                requested = true;
                engine.requestPairingCode(num, customCode || undefined)
                    .then((code) => {
                        pairingCodePrinted = true;
                        const raw = String(code).toUpperCase();
                        const pretty = jadibot.formatManzkenzPairingCode(raw);
                        const branded = customCode && raw === customCode;
                        console.log('');
                        box('◈ KODE PAIRING', [
                            ['Nomor', `+${num}`, C.ok],
                            ['Kode', pretty, C.brand.bold],
                            ['Jenis', branded ? 'custom' : 'acak dari server'],
                        ], C.warn);
                        logInfo('PAIRING', 'WhatsApp › Perangkat Tertaut › Tautkan dengan nomor telepon');
                        logInfo('PAIRING', 'Masukkan kode di atas, lalu tunggu sampai bot siap.');
                        console.log('');
                    })
                    .catch((err) => {
                        requested = false;
                        const msg = String(err?.message || err);
                        if (/429|rate-overlimit|rate over limit/i.test(msg)) {
                            box('◈ PAIRING DIBATASI', [
                                ['Sebab', 'Terlalu sering minta kode pairing'],
                                ['Saran', 'Tunggu 5-10 menit lalu jalankan ulang, atau pakai mode QR (pilih 2)'],
                            ], C.warn);
                            return;
                        }
                        logError('PAIRING', `Gagal minta kode: ${msg}`);
                    });
            };
            engine.client.once('auth_pairing_required', requestOnce);
            engine.client.once('auth_qr', requestOnce);
        }
    }

    await engine.connect();
}

/* ───────────── Boot ───────────── */
db.load();
loadPlugins();
if (config.hotReload && !process.env.MANZXY_SUPERVISED) watchPlugins(); // supervisor memantau seluruh proyek; jangan pasang pemantau plugin kedua
keepAlive.start();
// Panel web memakai port keep-alive yang sama (/panel dan /api/*)
if (keepAlive.server) webPanel.attachTo(keepAlive.server);
else webPanel.start(config.port);
payment.start({ handleIncomingMessage });
renewal.start({ handleIncomingMessage });
rental.start();
cleaner.start();
animeUpdates.start();
githubUpdate.start();
prayerTimes.start();

// Tentukan mode login sebelum koneksi: flag > sesi tersimpan > prompt.
(async () => {
    sessionState = readSessionState(sessionPath);
    usingSavedSession = sessionState.authenticated;
    if (!loginModeChosen) {
        isPairingMode = await askLoginMode();
        loginModeChosen = true;
    }
    await startBotZapo();
})().catch((err) => { logError('START', err); process.exit(1); });
