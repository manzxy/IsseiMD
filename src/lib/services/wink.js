const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const ROOT = path.join(__dirname, '..', '..', '..');
const CLI = path.join(__dirname, 'winkCli.mjs');
const DEFAULT_GID = path.join(ROOT, 'database', '.wink_gid');
const MAX_BUFFER = 10 * 1024 * 1024;
let featureCache = null;

function guessMime(buffer, hint = '') {
    const b = Buffer.isBuffer(buffer) ? buffer : Buffer.alloc(0);
    if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
    if (b.length >= 12 && b.toString('ascii', 4, 8) === 'ftyp') return 'video/mp4';
    const ext = String(hint || '').split('?')[0].toLowerCase();
    if (/\.png$/.test(ext)) return 'image/png';
    if (/\.(jpg|jpeg)$/.test(ext)) return 'image/jpeg';
    if (/\.webp$/.test(ext)) return 'image/webp';
    if (/\.(mp4|m4v)$/.test(ext)) return 'video/mp4';
    return 'application/octet-stream';
}

function cleanError(err) {
    const raw = String(err?.stderr || err?.stdout || err?.message || err || '').trim();
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const line = lines.reverse().find((l) => /\[wink\]|error|gagal|timeout|gagal|HTTP|tidak/i.test(l)) || lines[0] || 'Wink AI gagal memproses media.';
    return line
        .replace(/^\[wink\]\s*/i, '')
        .replace(/^error:\s*/i, '')
        .slice(0, 300);
}

async function execCli(args, timeoutMs = 60000) {
    try {
        const { stdout, stderr } = await execFileAsync(process.execPath, [CLI, ...args], {
            cwd: ROOT,
            timeout: timeoutMs,
            maxBuffer: MAX_BUFFER,
            encoding: 'utf8',
            env: {
                ...process.env,
                WINK_GID_CACHE: process.env.WINK_GID_CACHE || DEFAULT_GID
            }
        });
        return { stdout, stderr };
    } catch (err) {
        throw new Error(cleanError(err));
    }
}

function isAvailable() {
    return fs.existsSync(CLI);
}

async function listFeatures() {
    if (featureCache) return featureCache;
    try {
        const { stdout } = await execCli(['features'], 30000);
        const data = JSON.parse(stdout);
        featureCache = Array.isArray(data) ? data : [];
    } catch {
        featureCache = [];
    }
    return featureCache;
}

async function runWink({
    buffer,
    filename = 'media.jpg',
    mode = 'uhd',
    feature = '',
    gear = '',
    params = '',
    ops = '',
    pollMs = 3000,
    timeoutMs = 600000,
    retries = 8,
    token = '',
    gid = ''
} = {}) {
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('Media kosong atau tidak bisa diunduh.');
    if (!isAvailable()) throw new Error('Modul Wink CLI belum tersedia.');

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manzxy-wink-'));
    const safeName = String(filename || 'media.jpg').replace(/[^\w.\-]+/g, '_') || 'media.jpg';
    const inputPath = path.join(dir, safeName);
    fs.writeFileSync(inputPath, buffer);

    try {
        const args = [inputPath, '--json', '--poll-ms', String(Math.max(1000, Number(pollMs) || 3000)), '--timeout-ms', String(Math.max(10000, Number(timeoutMs) || 600000))];
        if (feature) args.push('--feature', String(feature));
        else args.push('--mode', String(mode || 'uhd'));
        if (gear) args.push('--gear', String(gear));
        if (params) args.push('--params', String(params));
        if (ops) args.push('--ops', String(ops));
        if (retries != null) args.push('--retries', String(retries));
        if (token) args.push('--token', String(token));
        if (gid) args.push('--gid', String(gid));

        const { stdout } = await execCli(args, Math.max(30000, Number(timeoutMs) + 60000));
        const start = stdout.indexOf('{');
        const result = JSON.parse(start >= 0 ? stdout.slice(start) : stdout);
        if (!result?.success) throw new Error('Wink tidak mengembalikan hasil yang valid.');
        if (!result.output || !fs.existsSync(result.output)) throw new Error('File hasil Wink tidak ditemukan.');

        const out = fs.readFileSync(result.output);
        const mimetype = guessMime(out, result.result_url || result.output);
        return {
            ...result,
            buffer: out,
            mimetype,
            isVideo: /^video\//.test(mimetype),
            filename: path.basename(result.output)
        };
    } finally {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch {
        }
    }
}

module.exports = { CLI, DEFAULT_GID, isAvailable, listFeatures, runWink, guessMime };
