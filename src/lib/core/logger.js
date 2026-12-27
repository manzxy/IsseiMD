/**
 * LOGGER — tampilan console VPS yang profesional.
 *
 * Prinsip desain:
 *  - Satu palet warna konsisten (indigo/cyan sebagai brand, warna semantik untuk status).
 *  - Tag modul sebagai badge berwarna + ikon status → mudah dipindai mata.
 *  - Kotak info rounded dengan kolom label yang rata.
 *  - Command log ringkas satu baris (bukan kotak besar) → console tetap bersih saat ramai.
 *
 * PENTING: format baris tetap `[HH:MM:SS] TAG       pesan` — Live Log di panel web
 * (lib/web/logbus.js) mengandalkan pola ini untuk menampilkan badge tag.
 */
const chalk = require('chalk');
const os = require('os');
const config = require('../../config');
const { clock, runtime } = require('./utils');

/* ───────────────────────── palet warna ───────────────────────── */

const C = {
    brand: chalk.hex('#818cf8'),      // indigo terang — identitas bot
    cyan: chalk.hex('#22d3ee'),
    dim: chalk.hex('#64748b'),
    ok: chalk.hex('#34d399'),
    warn: chalk.hex('#fbbf24'),
    err: chalk.hex('#f87171'),
    info: chalk.hex('#7dd3fc'),
    key: chalk.hex('#94a3b8'),
    val: chalk.hex('#e2e8f0'),
    accent: chalk.hex('#f472b6'),
    white: chalk.hex('#f8fafc'),
};

/** Warna badge per tag modul — fallback otomatis untuk tag tak dikenal. */
const TAG_COLORS = {
    MAIN: C.brand, START: C.cyan, SHUTDOWN: C.err, CONFIG: chalk.hex('#a78bfa'),
    KONEKSI: C.cyan, PAIRING: C.warn, JADIBOT: C.accent, WEB: C.brand, WEBDB: chalk.hex('#a78bfa'),
    WEBAUTH: C.brand, WEBGUARD: C.warn, PAYMENT: C.ok, SEWA: C.ok, RENTAL: C.ok, RENEWAL: C.ok,
    PLUGINS: chalk.hex('#a78bfa'), PLUGIN: chalk.hex('#a78bfa'), DB: chalk.hex('#a78bfa'),
    GUARD: C.err, VERSI: C.cyan, SCHEDULER: C.cyan, HANDLER: C.info, QUEUE: C.warn,
    REFERRAL: C.ok, OTP: C.warn, BACKUP: C.info, MSG: C.dim, CMD: C.ok, ANTICALL: C.err, PRAYER: C.ok,
};
const tagColor = (t) => TAG_COLORS[String(t || '').toUpperCase()] || C.info;

/* ───────────────────────── banner ───────────────────────── */

// "ISSEIMD" — blok ANSI Shadow. Semua baris WAJIB sama panjang.
const ART = [
    String.raw`██╗    ███████╗███████╗███████╗██╗    ███╗   ███╗██████╗ `,
    String.raw`██║    ██╔════╝██╔════╝██╔════╝██║    ████╗ ████║██╔══██╗`,
    String.raw`██║    ███████╗███████╗█████╗  ██║    ██╔████╔██║██║  ██║`,
    String.raw`██║    ╚════██║╚════██║██╔══╝  ██║    ██║╚██╔╝██║██║  ██║`,
    String.raw`██║    ███████║███████║███████╗██║    ██║ ╚═╝ ██║██████╔╝`,
    String.raw`╚═╝    ╚══════╝╚══════╝╚══════╝╚═╝    ╚═╝     ╚═╝╚═════╝ `
];
const GRADIENT = ['#f472b6', '#e879f9', '#a78bfa', '#818cf8', '#38bdf8', '#22d3ee'];

/* Gradien per karakter: warna bergeser diagonal dari baris ke baris. */
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const toHex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
const GRADIENT_RGB = GRADIENT.map(rgb);

function gradientLine(text, offset = 0) {
    const chars = [...text];
    const span = Math.max(1, chars.length - 1);
    return chars.map((ch, i) => {
        if (ch === ' ') return ch;
        const pos = ((i / span) + offset) % 1;
        const seg = pos * (GRADIENT_RGB.length - 1);
        const k = Math.min(GRADIENT_RGB.length - 2, Math.floor(seg));
        return chalk.hex(toHex(mix(GRADIENT_RGB[k], GRADIENT_RGB[k + 1], seg - k)))(ch);
    }).join('');
}

const ramMB = () => (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
const bar = (n) => '─'.repeat(n);
const IND = '  ';

/** Cetak kotak info rounded dengan border rata. rows = [[label, value, colorFn?]]
 *  Nilai yang panjang otomatis dilipat ke beberapa baris (kotak tetap ramping). */
function box(title, rows, color = C.brand) {
    const labelW = Math.max(...rows.map((r) => String(r[0]).length));
    const maxVal = Math.max(12, 52 - labelW);              // kotak tetap ramping ±60 kolom
    const wrap = (v) => {
        const words = String(v).split(/\s+/);
        const lines = [];
        let cur = '';
        for (const w of words) {
            if (cur && (cur + ' ' + w).length > maxVal) { lines.push(cur); cur = w; }
            else cur = cur ? cur + ' ' + w : w;
        }
        if (cur) lines.push(cur);
        return lines.length ? lines : [''];
    };
    const valW = Math.max(...rows.flatMap(([, v]) => wrap(v).map((l) => l.length)));
    const W = Math.max(title.length + 4, labelW + valW + 5); // lebar isi di antara border
    console.log(IND + C.dim('╭─ ') + color.bold(title) + ' ' + C.dim(bar(W - title.length - 3) + '╮'));
    rows.forEach(([k, v, fn]) => {
        wrap(v).forEach((part, i) => {
            const label = i === 0 ? String(k) : '';
            const line = ` ${C.key(label.padEnd(labelW))} ${C.dim(i === 0 ? '·' : ' ')} ${(fn || C.val)(part)}`;
            const pad = Math.max(0, W - 4 - labelW - part.length);
            console.log(IND + C.dim('│') + line + ' '.repeat(pad) + C.dim('│'));
        });
    });
    console.log(IND + C.dim('╰' + bar(W) + '╯'));
}

function printBanner(info = {}) {
    if (config.console.clear && !info.keepScreen) console.clear();
    console.log('');
    ART.forEach((line, i) => console.log('  ' + gradientLine(line, i * 0.04)));
    console.log('');
    console.log('  ' + C.brand.bold(config.botName) + C.dim(` v${config.version}`) +
        C.dim('  ·  ') + C.dim('WhatsApp Bot') + C.dim(' · ') + C.dim('Jadibot') + C.dim(' · ') + C.dim('Panel Web'));
    console.log('');
    box('◈ SYSTEM', [
        ['Bot', `${config.botName} v${config.version}`, C.brand.bold],
        ['Node.js', process.version],
        ['zapo-js', info.waVersion ? `v${info.waVersion}` : '-', C.warn],
        ['Platform', `${os.platform()} ${os.arch()} • ${os.cpus().length} CPU`],
        ['RAM Bot', `${ramMB()} MB`, C.ok],
        ['RAM VPS', `${((os.totalmem() - os.freemem()) / 1073741824).toFixed(2)} / ${(os.totalmem() / 1073741824).toFixed(2)} GB`],
        ['PID', String(process.pid)],
        ['Zona Waktu', config.timezone],
    ]);
    const session = info.session || null;
    const usingSession = Boolean(info.usingSession && session?.authenticated);
    box('◈ KONFIGURASI', [
        ['Mode', config.selfMode ? 'SELF (pribadi)' : 'PUBLIC (umum)', config.selfMode ? C.ok : C.warn],
        ['Login', usingSession ? 'Sesi tersimpan' : info.pairing ? 'Pairing Code' : 'QR Code', usingSession ? C.ok : undefined],
        ['Nomor', usingSession ? (session.meJid ? `+${String(session.meJid).split(':')[0]}` : '-') : info.pairing ? `+${config.pairingNumber}` : '-'],
        ['Prefix', config.multiPrefix ? config.prefixes.join('  ') : config.prefix],
        ['Jadibot', config.jadibot.enabled ? `ON (maks ${config.jadibot.max}, auto-restore ${config.jadibot.autoRestore ? 'ON' : 'OFF'})` : 'OFF'],
        ['Pairing Brand', config.customPairingCode || 'acak'],
        ['Root Owner', config.ownerNumber.join(', ')],
    ], C.accent);
    console.log('');
}

/** Ringkasan setelah bot terhubung. */
function printReady({ user, plugins, categories, commands, jadibots, dbStats }) {
    const top = [...(categories || [])].sort((a, b) => b.count - a.count).slice(0, 4)
        .map((c) => `${c.name}(${c.count})`).join(' · ');
    box('◈ BOT ONLINE', [
        ['Akun', user, C.ok.bold],
        ['Plugin', `${plugins} file • ${commands} command`],
        ['Kategori', `${categories.length} kategori • ${top}`, C.val],
        ['Jadibot', `${jadibots} sesi aktif`, C.accent],
        ['Database', `${dbStats.users} user • ${dbStats.groups} grup • ${dbStats.jadibots} jadibot`],
        ['Waktu', `${clock()} ${config.timezone}`, C.dim],
    ], C.ok);
    console.log(C.ok('  ✔ Siap menerima pesan') + C.dim(`   ·   RAM ${ramMB()} MB\n`));
}

/* ───────────────────────── baris log ───────────────────────── */

const ICONS = { info: '·', success: '✔', warn: '⚠', error: '✖', debug: '…' };

function stamp() { return C.dim(`[${clock()}]`); }

/** Badge tag berwarna, lebar tetap 10 karakter. */
function tag(label, color) {
    const t = String(label || '').toUpperCase().slice(0, 10);
    return color.bold(` ${t.padEnd(10)} `);
}

function line(level, t, msg) {
    const icon = C.dim(ICONS[level] || '·');
    console.log(`${stamp()} ${tag(t, tagColor(t))} ${icon} ${msg}`);
}

function logInfo(t, msg) { line('info', t, C.val(msg)); }
function logSuccess(t, msg) { line('success', t, C.ok(msg)); }
function logWarn(t, msg) { line('warn', t, C.warn(msg)); }
function logDebug(t, msg) { if (config.console.debug) line('debug', t, C.dim(msg)); }

function logError(t, errOrMsg) {
    const msg = errOrMsg instanceof Error ? errOrMsg.message : String(errOrMsg);
    line('error', t, C.err.bold(msg));
    if (config.console.stack && errOrMsg instanceof Error && errOrMsg.stack) {
        errOrMsg.stack.split('\n').slice(1, 4).forEach((l) => console.log(C.dim('             ' + l.trim())));
    }
}

/** Satu baris untuk semua pesan (aktifkan lewat config.console.logAllMessages). */
function logMessage({ pushname, senderNumber, isGroup, groupName, mtype, body, botLabel }) {
    if (!config.console.logAllMessages) return;
    const where = isGroup ? C.accent(groupName || 'Grup') : C.info('Private');
    const text = String(body || '').replace(/\s+/g, ' ').slice(0, 60);
    console.log(
        `${stamp()} ${tag('MSG', tagColor('MSG'))} ${C.val(pushname)}${C.dim(`(${senderNumber})`)} ` +
        `${C.dim('→')} ${where} ${C.dim(`[${mtype}]`)} ${C.dim(text)}${botLabel ? '  ' + C.dim(botLabel) : ''}`
    );
}

/** Command log ringkas satu baris — console tetap bersih saat bot ramai. */
function logCommand({ command, prefix, args = [], pushname, senderNumber, isGroup, groupName, isOwner, botLabel, execTime, status = 'OK', queue = 0 }) {
    if (!config.console.logCommands) return;
    const ok = status === 'OK';
    const icon = ok ? C.ok.bold('✔') : C.err.bold('✖');
    const role = isOwner ? chalk.bgHex('#818cf8').black(' OWNER ') : '';
    const where = isGroup ? C.accent(groupName || 'Grup') : C.info('Private');
    const argText = args.length ? C.dim(' ' + args.join(' ').slice(0, 36)) : '';
    const cmd = C.brand.bold(`${prefix}${command}`);
    console.log(
        `${stamp()} ${tag('CMD', ok ? C.ok : C.err)} ${icon} ${cmd}${argText} ` +
        `${C.dim('·')} ${C.val(pushname)}${role ? ' ' + role : ''} ${C.dim(`(${senderNumber})`)} ` +
        `${C.dim('·')} ${where} ${C.dim('·')} ${ok ? C.ok(`${execTime}ms`) : C.err(`${execTime}ms`)} ` +
        `${C.dim(`· RAM ${ramMB()} MB${queue ? ` · antrean ${queue}` : ''}`)}` +
        `${botLabel && botLabel !== 'MAIN' ? ` ${C.dim(botLabel)}` : ''}`
    );
}

const DISCONNECT_REASONS = {
    401: 'Logged Out', 402: 'Session Expired', 403: 'Forbidden', 405: 'Client Too Old',
    406: 'Banned', 409: 'Conflict', 500: 'Internal Error', 503: 'Service Unavailable',
    515: 'Restart Required', 516: 'Forced Logout',
};
const reasonName = (code) => (typeof code === 'string' && code
    ? code.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : DISCONNECT_REASONS[code] || 'Unknown');

module.exports = {
    C, box, printBanner, printReady, logCommand, logMessage, logInfo, logSuccess, logWarn, logError, logDebug,
    reasonName, runtime,
};
