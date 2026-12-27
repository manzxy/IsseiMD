/**
 * wink.js - Client AI UHD / HD / fitur AI Wink (vesdk.meitu.com) tanpa login dan tanpa cookie.
 *
 * Protokol & signer diadaptasi dari https://github.com/ValdazGT/wink-ai (MIT, (c) ValdazGT).
 * Tidak butuh akun: server memakai device id (gid) sebagai tamu. Token/cookie hanya opsional.
 * Tidak membutuhkan file env, login, maupun cookie.
 *
 * Pemakaian:
 *   node wink.js <file|url>                         AI UHD untuk video dan foto
 *   node wink.js <file> --mode hd|superhd|portrait|uhd
 *   node wink.js <file> --feature super-res --gear 4k
 *   node wink.js <file> --ops quality:1,denoise:2
 *   node wink.js <file> --out hasil.mp4 --json
 *   node wink.js features
 *   node wink.js progress <msg_id>
 *   node wink.js                                    mode interaktif (jika dijalankan di terminal)
 *
 * Opsi:
 *   --mode <nama>         uhd (default) | hd | superhd | portrait
 *   --level <1-4>         level quality AI repair (4 = AI UHD, video)
 *   --feature <nama>      fitur mandiri: super-res, old-photo-restore, text-erase, dll.
 *   --gear <nama>         gear untuk super-res: 1080p | 2k | 4k | 8k
 *   --ops <list>          operasi manual, contoh: quality:4,denoise:2
 *   --photo | --video     paksa jenis media
 *   --out <file>          simpan hasil ke file tertentu
 *   --params <k:v,...>    field tambahan untuk fitur mandiri
 *   --sr-mode <1-4>       shorthand sr_mode untuk super-res
 *   --json                matikan log progres (hasil tetap JSON)
 *   --poll-ms <ms>        interval polling (default 5000)
 *   --timeout-ms <ms>     batas waktu (default 900000)
 *   --retries <n>         retry saat antrean padat (default 8)
 *   --gid <id>            pakai device id tertentu
 *   --token <token>       Access-Token akun (opsional, tanpa login pun jalan)
 *   --dry-run             tampilkan request tanpa mengirim
 *
 * Contoh:
 *   node wink.js video.mp4
 *   node wink.js video.mp4 --mode hd --out video_hd.mp4
 *   node wink.js foto.jpg
 *   node wink.js foto.jpg --feature old-photo-restore --out restorasi.jpg
 *   node wink.js foto.jpg --feature super-res --gear 8k --out foto_8k.jpg
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE = 'https://vesdk.meitu.com';
const SIGN_ID = '6363893335161044992';
const WEB_CLIENT_ID = '1189857476';
const UPLOAD_SIGN_ID = '6184556760494309377';
const UPLOAD_MODULE = 'vesdk';
const VIDEO_TYPE = 'vesdk-wink-video';
const PHOTO_TYPE = 'vesdk-wink-photo';
const SIG_VERSION = '1.2';
const APP_VERSION = '3.22.5';
const UA = 'okhttp/4.12.0';
const STRATEGY_HOSTS = [
  'https://strategy.app.meitudata.com/',
  'https://strategy-secondary.app.meituyun.com/',
];
const GID_CACHE = process.env.WINK_GID_CACHE || path.join(process.cwd(), 'database', '.wink_gid');
const SECRETS = {
  [SIGN_ID]: 'Emgp*Euwy+$f8#bT',
  [UPLOAD_SIGN_ID]: 'aTq3qEh_1ILmsPIt',
};

const MODES = {
  hd: { kind: 'quality', level: 1, label: 'hd' },
  superhd: { kind: 'quality', level: 2, label: 'superhd' },
  portrait: { kind: 'quality', level: 3, label: 'portrait' },
  uhd: { kind: 'quality', level: 4, label: 'uhd' },
};

const FEATURES = {
  'quality-hd': { type: '2', media: 'photo', title: 'Quality HD', note: '2x photo upscale', aliases: ['hd-photo', 'upscale'] },
  'super-res': { type: '6', media: 'photo', title: 'Super resolution (photo)', params: { sr_mode: '1' }, gears: { '1080p': '1', '2k': '2', '4k': '3', '8k': '4' }, note: 'sr_mode: 1080p, 2K, 4K atau 8K', aliases: ['super', 'sr', 'upscale-sr'] },
  'portrait-enhance': { type: '10', media: 'photo', title: 'Portrait enhance', aliases: ['portrait'] },
  'color-enhance': { type: '11', media: 'photo', title: 'Color boost', note: 'hasil MP4 1 frame', aliases: ['color-boost', 'vivid'] },
  'color-unify': { type: '12', media: 'photo', title: 'Color unify', note: 'upscale ~3.3x + tone', aliases: ['white-balance', 'tone-unify'] },
  'night-enhance': { type: '14', media: 'photo', title: 'Night enhance (medium)', aliases: ['night'] },
  denoise: { type: '8', media: 'photo', title: 'Denoise (low)', aliases: ['noise'] },
  'text-erase': { type: '15', media: 'photo', title: 'Text erase', aliases: ['subtitle-erase', 'remove-text'] },
  'concert-restore': { type: '73', media: 'photo', title: 'Concert restore' },
  'face-hd': { type: '90', media: 'photo', title: 'Face HD', note: 'hasil MP4 singkat', aliases: ['face-super-res'] },
  'head-wrap': { type: '91', media: 'photo', title: 'Head wrap' },
  'cinematic-photo': { type: '126', media: 'photo', title: 'Cinematic restore (photo)' },
  'de-gray': { type: '124', media: 'photo', title: 'De-gray color adjust', note: '2x photo upscale' },
  'old-photo-restore': { type: '174', media: 'photo', title: 'Old photo restore', aliases: ['old-photo', 'restore-old', 'de-scratch'] },
  'night-enhance-video': { type: '13', media: 'video', title: 'Night enhance (high)', aliases: ['night-video'] },
  'super-res-video': { type: '4', media: 'video', title: 'Super resolution 1080P (video)', params: { sr_mode: '1' }, gears: { '1080p': '1' }, aliases: ['super-video'] },
  'frame-interpolation': { type: '3', media: 'video', title: 'Frame interpolation', aliases: ['frames', 'interpolate'] },
  'color-enhance-video': { type: '9', media: 'video', title: 'Color boost (video)', aliases: ['color-boost-video'] },
  'watermark-erase': { type: '5', media: 'video', title: 'Watermark erase', aliases: ['remove-watermark'] },
  'expand-video': { type: '36', media: 'video', title: 'AI expand (video)', aliases: ['outpaint-video', 'ai-expand'] },
  cutout: { type: '44', media: 'video', title: 'Video cutout', aliases: ['matting', 'bg-remove'] },
};

const FEATURE_ALIASES = {};
for (const [key, f] of Object.entries(FEATURES)) {
  for (const a of f.aliases || []) FEATURE_ALIASES[a] = key;
}

const OP_TYPE = { quality: 1, super: 2, denoise: 3, color: 4, night: 5, frames: 6, shake: 7 };
const LEVEL_POLLING = new Map([
  ['quality:1:1', 1], ['quality:1:2', 11], ['quality:1:3', 13], ['quality:1:4', 54],
  ['quality:0:1', 2], ['quality:0:2', 12], ['quality:0:3', 24], ['quality:0:4', 55],
  ['super:1:1', 5], ['super:1:2', 5], ['super:1:3', 5],
  ['super:0:1', 6], ['super:0:2', 6], ['super:0:3', 6],
  ['denoise:1:1', 9], ['denoise:1:2', 9], ['denoise:1:3', 9],
  ['denoise:0:1', 10], ['denoise:0:2', 10], ['denoise:0:3', 10],
  ['color:1:1', 14], ['color:0:1', 15],
  ['night:1:1', 19], ['night:1:2', 19], ['night:0:1', 20], ['night:0:2', 20],
  ['frames:1:1', 4],
  ['shake:1:1', null], ['shake:1:2', null], ['shake:1:3', null],
]);

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi|flv|3gp|3g2|ts|mts|m2ts|wmv|gif)$/i;
const PHOTO_EXT = /\.(jpg|jpeg|png|webp|bmp|heic|heif|tif|tiff|avif)$/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function log(msg, quiet) {
  if (!quiet) console.error(msg);
}

function randomGid() {
  return String(Math.floor(1e9 + Math.random() * 9e9));
}

function md5NibbleSwapHex(buf) {
  const d = crypto.createHash('md5').update(buf).digest();
  let out = '';
  for (const b of d) out += (b & 0x0f).toString(16) + (b >> 4).toString(16);
  return out;
}

function pathOf(urlPath) {
  let p = urlPath || '';
  if (p.startsWith('/v')) {
    const i = p.indexOf('/', 2);
    p = i !== -1 ? p.slice(i + 1) : p;
  } else if (p.startsWith('/')) {
    p = p.slice(1);
  }
  return p;
}

function sign(urlPath, values, clientId, tsMs) {
  const ts = tsMs == null ? Date.now() : tsMs;
  const parts = [Buffer.from(pathOf(urlPath), 'utf8')];
  for (const v of values.map(String).slice().sort()) parts.push(Buffer.from(v, 'utf8'));
  parts.push(Buffer.from(SECRETS[String(clientId)] || '', 'utf8'));
  parts.push(Buffer.from(String(ts), 'ascii'));
  return { sig: md5NibbleSwapHex(Buffer.concat(parts)), sigTime: String(ts), sigVersion: SIG_VERSION };
}

function signedParams(urlPath, params, clientId, opts = {}) {
  const values = params.map(([, v]) => String(v));
  if (opts.token) values.unshift(opts.token);
  const { sig, sigTime, sigVersion } = sign(urlPath, values, clientId, opts.tsMs);
  return params.concat([['sig', sig], ['sigTime', sigTime], ['sigVersion', sigVersion]]);
}

function tokenFromCookie(cookie) {
  if (!cookie) return '';
  for (const part of cookie.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === 'auth_token') {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return part.slice(i + 1).trim(); }
    }
  }
  return '';
}

function resolveToken(explicit) {
  if (explicit) return explicit;
  if (process.env.WINK_TOKEN) return process.env.WINK_TOKEN;
  return tokenFromCookie(process.env.WINK_COOKIE || '');
}

function readCachedGid() {
  try { return fs.readFileSync(GID_CACHE, 'utf8').trim() || null; } catch { return null; }
}

function cacheGid(gid) {
  try { fs.mkdirSync(path.dirname(GID_CACHE), { recursive: true }); fs.writeFileSync(GID_CACHE, String(gid) + '\n', { mode: 0o600 }); } catch {}
}

function commonParams(client, extra) {
  const m = new Map();
  m.set('client_id', client.clientId);
  m.set('version', APP_VERSION);
  m.set('vesdk_version', '7.11.4');
  m.set('client_language', 'zh_CN');
  m.set('client_os', '14');
  m.set('client_model', 'Pixel 6');
  m.set('client_network', 'wifi');
  m.set('client_channel_id', 'official');
  m.set('invoke_from', '1');
  if (client.gid) m.set('gid', String(client.gid));
  m.set('client_timestamp', String(Date.now()));
  for (const [k, v] of extra || []) m.set(k, v);
  return [...m.entries()];
}

async function apiRequest(method, urlPath, params, client, timeout = 30000) {
  const signed = signedParams(urlPath, params, client.signId, client.token ? { token: client.token } : {});
  const qs = new URLSearchParams(signed).toString();
  const headers = {
    'User-Agent': UA,
    'MT-User-Agent': `mtxx-${APP_VERSION}-Pixel 6-android-14 VESDK/7.11.4 ${UA}`,
    'Accept': 'application/json',
  };
  if (client.token) headers['Access-Token'] = client.token;
  const url = `${BASE}/${urlPath.replace(/^\//, '')}` + (method === 'GET' ? `?${qs}` : '');
  const init = { method, headers };
  if (method !== 'GET') {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    init.body = qs;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  init.signal = ctrl.signal;
  try {
    const res = await fetch(url, init);
    const text = await res.text();
    return { status: res.status, body: text };
  } finally {
    clearTimeout(timer);
  }
}

function parseJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

async function api(method, urlPath, extra, client, timeout) {
  const r = await apiRequest(method, urlPath, commonParams(client, extra), client, timeout);
  const json = parseJson(r.body);
  return { ...r, json };
}

function unwrapResponse(r) {
  return r.json || { meta: { code: -1, error: r.body } };
}

function randHex(n) {
  return crypto.randomBytes(n).toString('hex');
}

function makeGuuid() {
  const u = crypto.randomUUID();
  let c = 0xffffffff;
  for (const ch of Buffer.from(('tatstm01' + u).toLowerCase(), 'utf8')) {
    c ^= ch;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1));
  }
  return 'a0' + ((c ^ 0xffffffff) >>> 0).toString(16) + '-' + u;
}

const GID_APP_KEY = Buffer.from('844506C7C008CF1B', 'hex');
const GID_RSA_PUB = crypto.createPublicKey({
  key: Buffer.from('MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCIG21isWaUasAwETI38MyRC6mSW4iibBzBD08Pco3Kz/4f+bP39zLT7NACtVtQ3C1L20g99r2OStlcPrzWs76GnjR6ypsMNh8SxWI4w72IEuyF4yoaQKHYNmiQDApM8IlkPIdEN8NptVLNkKk5XyVj/cP/KCzRy0Ig4qbak5VFgQIDAQAB', 'base64'),
  format: 'der',
  type: 'spki',
});
const GID_HOSTS = ['https://gondar.meitustat.com', 'https://gm.meiba.com', 'https://gm.meitubase.com'];

function gidRecord(model = 'Pixel 6') {
  return {
    imei: '', iccid: '', android_id: randHex(8), mac_addr: '', advertising_id: '',
    g_uuid: makeGuuid(), vaid: '', oaid: '', aaid: '', model, deviceInitTime: '0',
  };
}

function gidPayload() {
  return {
    gid: '',
    sdk_version: '7.12.11',
    old_info: {
      imei: '', iccid: '', android_id: '', mac_addr: '', advertising_id: '',
      g_uuid: '', vaid: '', oaid: '', aaid: '', model: '', deviceInitTime: '',
    },
    current_info: gidRecord(),
    device_info: {
      device_model: 'Pixel 6', brand: 'Google', os_type: 'Android', os_version: '14',
      carrier: '', network: 'wifi', cpu_processor: '', cpu_abis: '[arm64-v8a]',
    },
    android_update_count: '',
    p_ver: 1,
    old_token: '',
  };
}

function buildGidFrame(info) {
  const aesKey = Buffer.from(randHex(16), 'hex');
  const aesIv = Buffer.from(randHex(16), 'hex');
  const cipher = crypto.createCipheriv('aes-128-cbc', aesKey, aesIv);
  const body = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(info), 'utf8')), cipher.final()]);
  const ts = Date.now();
  const forSign = Buffer.concat([Buffer.alloc(8), body]);
  forSign.writeBigUInt64BE(BigInt(ts), 0);
  const md5 = crypto.createHash('md5').update(forSign).digest();
  const rsaBlob = crypto.publicEncrypt({ key: GID_RSA_PUB, padding: crypto.constants.RSA_PKCS1_PADDING }, aesKey);
  const hdr = Buffer.alloc(2 + GID_APP_KEY.length + 8 + md5.length + aesIv.length + rsaBlob.length);
  let o = 0;
  hdr.writeUInt16BE(1, o); o += 2;
  GID_APP_KEY.copy(hdr, o); o += GID_APP_KEY.length;
  hdr.writeBigUInt64BE(BigInt(ts), o); o += 8;
  md5.copy(hdr, o); o += md5.length;
  aesIv.copy(hdr, o); o += aesIv.length;
  rsaBlob.copy(hdr, o);
  const total = 7 + hdr.length + body.length;
  const head = Buffer.alloc(7);
  head.writeUInt8(4, 0);
  head.writeInt32BE(total, 1);
  head.writeInt16BE(hdr.length, 5);
  return { body: Buffer.concat([head, hdr, body]), aesKey, aesIv };
}

function parseGidFrame(buf, aesKey, aesIv) {
  if (!buf || buf.length < 8) return { state: -1 };
  const total = buf.readInt32BE(0);
  const s = buf.readInt16BE(4);
  const state = buf.readInt16BE(6);
  if (state !== 1 && state !== 2) return { state };
  let off = 8 + (s - 2);
  const body = buf.subarray(off, off + ((total - s) - 6));
  try {
    const d = crypto.createDecipheriv('aes-128-cbc', aesKey, aesIv);
    return { state, json: JSON.parse(Buffer.concat([d.update(body), d.final()]).toString('utf8')) };
  } catch {
    return { state, json: null };
  }
}

async function mintGid() {
  const { body, aesKey, aesIv } = buildGidFrame(gidPayload());
  for (const h of GID_HOSTS) {
    try {
      const res = await fetch(h + '/refresh_gid', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body,
        signal: AbortSignal.timeout(30000),
      });
      const buf = Buffer.from(await res.arrayBuffer());
      const parsed = parseGidFrame(buf, aesKey, aesIv);
      if (parsed.json && parsed.json.gid) return String(parsed.json.gid);
      if (parsed.state === 1 || parsed.state === 2) break;
    } catch {}
  }
  return null;
}

function jpegSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    if (marker === 0xda || marker === 0xd9) break;
    i += 2 + len;
  }
  return null;
}

function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function readBoxHeader(buf, pos, end) {
  if (pos + 8 > end) return null;
  let size = buf.readUInt32BE(pos);
  const type = buf.toString('ascii', pos + 4, pos + 8);
  let header = 8;
  if (size === 1) {
    if (pos + 16 > end) return null;
    size = Number(buf.readBigUInt64BE(pos + 8));
    header = 16;
  } else if (size === 0) {
    size = end - pos;
  }
  if (size < header || pos + size > end) return null;
  return { type, start: pos, size, header, end: pos + size };
}

function parseMp4(buf) {
  const root = readBoxHeader(buf, 0, Math.min(buf.length, 1 << 30));
  if (!root || root.type !== 'ftyp') return null;
  const info = { timescale: 0, duration: 0, tracks: [], video: null };
  const containers = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf', 'udta']);
  function walk(start, end) {
    let pos = start;
    while (pos + 8 <= end) {
      const b = readBoxHeader(buf, pos, end);
      if (!b) break;
      const body = b.start + b.header;
      const view = buf.subarray(0, b.end);
      if (b.type === 'mvhd') {
        const v = view[body];
        if (v === 1) { info.timescale = view.readUInt32BE(body + 20); info.duration = Number(view.readBigUInt64BE(body + 24)); }
        else { info.timescale = view.readUInt32BE(body + 12); info.duration = view.readUInt32BE(body + 16); }
      } else if (b.type === 'tkhd') {
        const v = view[body];
        const off = v === 1 ? 88 : 76;
        info.tracks.push({ width: Math.round(view.readUInt32BE(body + off) / 65536), height: Math.round(view.readUInt32BE(body + off + 4) / 65536) });
      } else if (b.type === 'hdlr') {
        const tr = info.tracks[info.tracks.length - 1];
        if (tr) tr.handler = view.toString('ascii', body + 8, body + 12);
      } else if (b.type === 'mdhd') {
        const v = view[body];
        const ts = v === 1 ? view.readUInt32BE(body + 20) : view.readUInt32BE(body + 12);
        const tr = info.tracks[info.tracks.length - 1];
        if (tr) tr.timescale = ts;
      } else if (b.type === 'stts') {
        const entries = view.readUInt32BE(body + 4);
        if (entries > 0) {
          const delta = view.readUInt32BE(body + 12);
          const tr = info.tracks[info.tracks.length - 1];
          if (tr && delta > 0) tr.delta = delta;
        }
      } else if (b.type === 'stsz') {
        const count = view.readUInt32BE(body + 8);
        const tr = info.tracks[info.tracks.length - 1];
        if (tr) tr.frames = count;
      }
      if (containers.has(b.type)) walk(body, b.end);
      pos = b.end;
    }
  }
  walk(root.end, buf.length);
  const video = info.tracks.find((t) => t.handler === 'vide');
  if (!video) return null;
  const durationMs = info.timescale > 0 ? Math.round((info.duration / info.timescale) * 1000) : 0;
  let fps = 0;
  if (video.timescale > 0 && video.delta > 0) fps = video.timescale / video.delta;
  else if (video.frames > 0 && durationMs > 0) fps = video.frames / (durationMs / 1000);
  return { width: video.width, height: video.height, duration: durationMs, fps: Math.round(fps * 1000) / 1000, frames: video.frames || 0 };
}

function inspectMedia(buf) {
  const jpg = jpegSize(buf);
  const png = jpg ? null : pngSize(buf);
  if (jpg || png) {
    const s = jpg || png;
    return { kind: 'photo', mime: jpg ? 'image/jpeg' : 'image/png', width: s.width, height: s.height, size: buf.length };
  }
  const mp4 = parseMp4(buf);
  if (mp4) {
    return {
      kind: 'video', mime: 'video/mp4', width: mp4.width, height: mp4.height, size: buf.length,
      duration: mp4.duration, fps: mp4.fps, frames: mp4.frames, orientation_tag: 0,
    };
  }
  return { kind: null, width: 0, height: 0, size: buf.length };
}

function mediaFields(info, video) {
  const fields = { width: String(info.width || 0), height: String(info.height || 0), size: String(info.size || 0) };
  if (video || info.kind === 'video') {
    fields.duration = String(info.duration || 0);
    fields.fps = String(info.fps || 0);
    fields.frames = String(info.frames || 0);
    fields.orientation_tag = String(info.orientation_tag || 0);
  }
  return fields;
}

function defaultUploadType(filename, video) {
  if (video === false || PHOTO_EXT.test(filename || '')) return PHOTO_TYPE;
  if (VIDEO_EXT.test(filename || '')) return VIDEO_TYPE;
  return video ? VIDEO_TYPE : PHOTO_TYPE;
}

function defaultSuffix(filename, type) {
  const m = String(filename || '').match(/\.([A-Za-z0-9]+)$/);
  if (m) return m[1].toLowerCase();
  return type === PHOTO_TYPE ? 'jpg' : 'mp4';
}

function guessMime(filename, info) {
  if (info && info.mime) return info.mime;
  const f = String(filename || '');
  if (/\.(jpg|jpeg)$/i.test(f)) return 'image/jpeg';
  if (/\.png$/i.test(f)) return 'image/png';
  if (/\.webp$/i.test(f)) return 'image/webp';
  if (/\.(mov)$/i.test(f)) return 'video/quicktime';
  if (/\.(webm)$/i.test(f)) return 'video/webm';
  if (/\.(mp4|m4v)$/i.test(f)) return 'video/mp4';
  return 'application/octet-stream';
}

function multipart(fields, fileField, filename, mime, data) {
  const boundary = '----wink' + crypto.randomBytes(12).toString('hex');
  const parts = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${fileField}"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`));
  parts.push(Buffer.isBuffer(data) ? data : Buffer.from(data));
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}

async function requestUploadPolicy(opts) {
  const type = opts.type || VIDEO_TYPE;
  const params = [
    ['app', UPLOAD_MODULE],
    ['type', type],
    ['count', '1'],
    ['version', '1.2.0.9'],
    ['app_version', APP_VERSION],
    ['support_s3_upload', 'true'],
    ['suffix', opts.suffix == null ? defaultSuffix(opts.filename, type) : opts.suffix],
    ['platform', 'android'],
  ];
  const values = params.map(([, v]) => String(v));
  if (opts.accessToken) values.push(opts.accessToken);
  const { sig, sigTime, sigVersion } = sign('upload/policy', values, UPLOAD_SIGN_ID);
  const qs = new URLSearchParams(params.concat([['sig', sig], ['sigTime', sigTime], ['sigVersion', sigVersion]])).toString();
  let lastErr;
  for (const h of STRATEGY_HOSTS) {
    try {
      const res = await fetch(h + 'upload/policy?' + qs, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
      const text = await res.text();
      const json = parseJson(text);
      if (Array.isArray(json) && json[0]) return json[0];
      lastErr = new Error('upload/policy: ' + text.slice(0, 300));
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('upload/policy gagal');
}

async function uploadBuffer(data, opts) {
  const policy = await requestUploadPolicy(opts);
  const order = policy.order || ['qiniu'];
  if (order.includes('qiniu') && policy.qiniu && opts.useOss !== true) {
    const qi = policy.qiniu;
    const { body, contentType } = multipart({ token: qi.token, key: qi.key }, 'file', opts.filename || 'video.mp4', guessMime(opts.filename, opts.info), data);
    const res = await fetch((qi.url || 'https://up-qagw.meitudata.com') + '/', {
      method: 'POST',
      headers: { 'Content-Type': contentType, 'User-Agent': UA },
      body,
      signal: AbortSignal.timeout(180000),
    });
    const text = await res.text();
    const json = parseJson(text) || { raw: text };
    if (json.url) return { url: json.url, storage: 'qiniu', policy, response: json };
    throw new Error('upload qiniu gagal: ' + JSON.stringify(json).slice(0, 300));
  }
  const oss = policy.oss;
  if (oss && oss.credentials) {
    const date = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
    const dateShort = date.slice(0, 8);
    const host = (oss.url || 'https://upload.meitudata.com').replace(/^https?:\/\//, '');
    const key = oss.key;
    const contentMd5 = crypto.createHash('md5').update(data).digest('base64');
    const scope = `${dateShort}/${oss.region}/oss/aliyun_v4_request`;
    const canonicalHeaders = `content-md5:${contentMd5}\nhost:${host}\nx-oss-date:${date}\nx-oss-security-token:${oss.credentials.session_token}\n`;
    const signedHeaders = 'content-md5;host;x-oss-date;x-oss-security-token';
    const canonicalRequest = ['PUT', '/' + key, '', canonicalHeaders, signedHeaders, crypto.createHash('sha256').update(data).digest('hex')].join('\n');
    const stringToSign = ['OSS4-HMAC-SHA256', date, scope, crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n');
    const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
    const signingKey = hmac(hmac(hmac(hmac('aliyun_v4' + oss.credentials.secret_key, dateShort), oss.region), 'oss'), 'aliyun_v4_request');
    const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');
    const authorization = `OSS4-HMAC-SHA256 Credential=${oss.credentials.access_key}/${scope}, Signature=${signature}`;
    const res = await fetch(`https://${host}/${key}`, {
      method: 'PUT',
      headers: {
        'Content-MD5': contentMd5,
        'x-oss-date': date,
        'x-oss-security-token': oss.credentials.session_token,
        'x-oss-content-sha256': 'UNSIGNED-PAYLOAD',
        'Authorization': authorization,
      },
      body: data,
      signal: AbortSignal.timeout(180000),
    });
    const text = await res.text();
    if (res.ok) return { url: oss.access_url || `https://${host}/${key}`, storage: 'oss', policy, response: text };
    throw new Error('upload OSS gagal: HTTP ' + res.status + ' ' + text.slice(0, 300));
  }
  throw new Error('provider upload tidak tersedia: ' + JSON.stringify(order));
}

function featureKey(name) {
  const key = FEATURE_ALIASES[name] || name;
  if (!FEATURES[key]) throw new Error(`feature tidak dikenal: "${name}" (lihat: node wink.js features)`);
  return key;
}

function resolveParams(opts) {
  const params = {};
  if (opts.params) {
    for (const item of String(opts.params).split(',')) {
      const i = item.indexOf(':');
      if (i > 0) params[item.slice(0, i).trim()] = item.slice(i + 1).trim();
    }
  }
  if (opts.srMode != null) params.sr_mode = String(opts.srMode);
  return params;
}

function resolveFeature(opts) {
  if (!opts.feature) return null;
  const key = featureKey(opts.feature);
  const f = FEATURES[key];
  const params = { ...(f.params || {}), ...resolveParams(opts) };
  if (opts.gear != null) {
    if (!f.gears) throw new Error(`feature "${key}" tidak punya gear`);
    const g = f.gears[String(opts.gear).toLowerCase()];
    if (g == null) throw new Error(`gear tidak dikenal: "${opts.gear}" (pilihan: ${Object.keys(f.gears).join(' | ')})`);
    params.sr_mode = g;
  }
  return { key, ...f, params };
}

function parseOps(text) {
  return String(text).split(',').filter(Boolean).map((s) => {
    const [k, l] = s.split(':');
    const kind = (k || '').trim();
    if (!OP_TYPE[kind]) throw new Error('operasi tidak dikenal: ' + kind);
    return [kind, parseInt(l || '1', 10)];
  });
}

function aiRepairParam(kind, level, video, openDegree) {
  const p = {};
  if (kind === 'quality' && video && level === 3) {
    if (openDegree != null) p.open_degree = openDegree;
  } else if (kind === 'quality' && !video && [1, 2, 3].includes(level)) {
    p.return_ext = 1;
  } else if (kind === 'super') {
    p.sr_mode = level === 1 ? 1 : (level === 2 ? 2 : 3);
  } else if (kind === 'denoise') {
    p.denoise_level = { 1: 'low', 2: 'median', 3: 'high' }[level];
  } else if (kind === 'night') {
    p.denoise_level = { 1: 'low', 2: 'median' }[level];
  }
  return p;
}

function buildOperations(ops, video, openDegree) {
  const operationList = [];
  const params = {};
  for (const [kind, level] of ops) {
    operationList.push({ type: OP_TYPE[kind], level });
    const key = LEVEL_POLLING.get(`${kind}:${video ? 1 : 0}:${level}`);
    if (key != null) params[String(key)] = aiRepairParam(kind, level, video, openDegree);
  }
  return {
    ext_params: JSON.stringify({ operationList }),
    quality_ai_params: JSON.stringify(params),
  };
}

function buildDelivery(sourceUrl, opts, info) {
  if (opts.proPhoto) {
    return {
      type: '124',
      source_url: sourceUrl,
      media_info: opts.mediaInfo || '{}',
      j420_trans: String(opts.j420Trans == null ? 0 : opts.j420Trans),
      ext_params: JSON.stringify({ operationList: [{ type: 1, level: 1 }] }),
      from_ai_uhd_page: '1',
      location: 'picture_quality',
      quality_repair_page_version: '1',
      extra_task_list_types: '[1]',
    };
  }
  if (opts.feature) {
    const fields = {
      type: String(opts.feature.type),
      source_url: sourceUrl,
      media_info: opts.mediaInfo || '{}',
      j420_trans: String(opts.j420Trans == null ? 0 : opts.j420Trans),
    };
    if (info) {
      const mf = mediaFields(info, opts.feature.media === 'video');
      for (const [k, v] of Object.entries(mf)) fields[k] = v;
    }
    for (const [k, v] of Object.entries(opts.feature.params || {})) if (v != null) fields[k] = String(v);
    return fields;
  }
  const ops = opts.ops || [['quality', opts.level == null ? 4 : opts.level]];
  const { quality_ai_params, ext_params } = buildOperations(ops, opts.video, opts.openDegree);
  return {
    type: opts.video ? '22' : '23',
    source_url: sourceUrl,
    media_info: opts.mediaInfo || '{}',
    quality_ai_params,
    ext_params,
    j420_trans: String(opts.j420Trans == null ? 0 : opts.j420Trans),
  };
}

const RETRY_DELAYS_MS = [1000, 1000, 1000, 1000, 1000, 1500, 2000, 3000, 5000, 8000, 12000];

async function deliverWithRetry(client, fields, opts) {
  const max = opts.retries == null ? 8 : opts.retries;
  let renewed = false;
  let paced = 0;
  for (;;) {
    const d = await api('POST', '/meitu_ai/delivery', Object.entries(fields).filter(([, v]) => v != null), client);
    const dj = unwrapResponse(d);
    const code = dj.meta && dj.meta.code;
    if (d.status === 200 && code === 0) return dj;
    if (code === 1999) {
      if (!renewed) {
        renewed = true;
        const minted = await mintGid();
        if (minted) client.gid = minted;
        else client.gid = randomGid();
        cacheGid(client.gid);
        log(`[wink] antrean penuh, ganti gid -> ${client.gid}`, opts.quiet);
        continue;
      }
      if (paced < max) {
        const base = RETRY_DELAYS_MS[Math.min(paced, RETRY_DELAYS_MS.length - 1)];
        const wait = Math.round(base * (0.85 + Math.random() * 0.3));
        paced++;
        client.gid = randomGid();
        log(`[wink] masih penuh, retry ${paced}/${max} dalam ${wait}ms (gid ${client.gid})`, opts.quiet);
        await sleep(wait);
        continue;
      }
    }
    const err = new Error(`delivery gagal: HTTP ${d.status} ${(dj.meta && (dj.meta.error || dj.meta.msg)) || d.body.slice(0, 200)}`);
    err.response = dj;
    throw err;
  }
}

async function pollTask(client, msgId, opts) {
  const pollMs = opts.pollMs || 5000;
  const deadline = Date.now() + (opts.timeoutMs || 900000);
  let n = 0;
  while (Date.now() < deadline) {
    await sleep(pollMs);
    n++;
    const q = await api('GET', '/meitu_ai/query', [['msg_id', msgId], ['invoke_from', '1']], client);
    const qj = unwrapResponse(q);
    const r = qj.response || {};
    if (r.media_info_list && r.media_info_list.length && r.error_code === 0) return r.media_info_list[0];
    if (r.error_code && r.error_code !== 0 && r.error_code !== 29901) {
      const err = new Error(`task gagal: ${r.error_code} ${r.error_msg || ''}`);
      err.response = r;
      throw err;
    }
    const alg = r.duration && r.duration.alg_process_time;
    log(`[wink] poll ${n}: ${r.error_code === 29901 ? 'antre' : 'proses'}${alg ? ` (${alg}ms)` : ''}`, opts.quiet);
  }
  throw new Error('timeout menunggu hasil');
}

function guessExt(url, contentType, video) {
  try {
    const ext = path.extname(new URL(url).pathname).slice(1).toLowerCase();
    if (ext && ext.length <= 5) return ext;
  } catch {}
  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('jpeg')) return 'jpg';
  if (ct.includes('png')) return 'png';
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('mp4')) return 'mp4';
  if (ct.includes('quicktime')) return 'mov';
  return video ? 'mp4' : 'jpg';
}

function autoOutputPath(input, label, resultUrl, contentType, video) {
  const ext = guessExt(resultUrl, contentType, video);
  if (/^https?:\/\//i.test(input)) {
    const base = path.basename(new URL(input).pathname).replace(/\.[^.]+$/, '') || 'wink';
    return path.join(process.cwd(), `${base}_wink_${label}.${ext}`);
  }
  const abs = path.resolve(input);
  const base = path.basename(abs, path.extname(abs));
  return path.join(path.dirname(abs), `${base}_wink_${label}.${ext}`);
}

async function downloadResult(url, outPath) {
  const res = await fetch(url, { signal: AbortSignal.timeout(180000) });
  if (!res.ok) throw new Error('download gagal: HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, buf);
  return { bytes: buf.length, contentType: res.headers.get('content-type') || '' };
}

function parseArgs(argv) {
  const opts = { quiet: false, download: true };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => argv[++i];
    if (a === '--mode') opts.mode = String(val()).toLowerCase();
    else if (a === '--level') opts.level = parseInt(val(), 10);
    else if (a === '--feature') opts.feature = val();
    else if (a === '--gear') opts.gear = val();
    else if (a === '--ops') opts.ops = parseOps(val());
    else if (a === '--photo') opts.video = false;
    else if (a === '--video') opts.video = true;
    else if (a === '--out') opts.out = val();
    else if (a === '--params') { const v = val(); opts.params = opts.params ? opts.params + ',' + v : v; }
    else if (a === '--sr-mode') opts.srMode = val();
    else if (a === '--open-degree') opts.openDegree = parseInt(val(), 10);
    else if (a === '--media-info') opts.mediaInfo = val();
    else if (a === '--j420') opts.j420Trans = val();
    else if (a === '--poll-ms') opts.pollMs = parseInt(val(), 10);
    else if (a === '--timeout-ms') opts.timeoutMs = parseInt(val(), 10);
    else if (a === '--retries') opts.retries = parseInt(val(), 10);
    else if (a === '--gid') opts.gid = val();
    else if (a === '--token') opts.token = val();
    else if (a === '--json' || a === '--quiet') opts.quiet = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '-h' || a === '--help') opts.help = true;
    else pos.push(a);
  }
  return { opts, pos };
}

function usage() {
  console.error(`wink.js - AI UHD / HD / fitur AI Wink tanpa login

Pemakaian:
  node wink.js <file|url> [opsi]
  node wink.js features
  node wink.js progress <msg_id>

Mode:
  uhd (default)   AI UHD untuk video dan foto
  hd              HD / kualitas 1
  superhd         Super HD / kualitas 2
  portrait        Portrait enhance / kualitas 3

Opsi umum:
  --out <file>        simpan hasil ke path tertentu
  --feature <nama>    fitur mandiri (lihat: node wink.js features)
  --gear <nama>       gear super-res: 1080p | 2k | 4k | 8k
  --ops <list>        contoh: quality:4,denoise:2
  --photo | --video   paksa jenis media
  --params <k:v,...>  field tambahan fitur
  --json              sembunyikan log progres
  --gid <id>          device id tertentu
  --token <token>     Access-Token akun (opsional)
  --dry-run           lihat request tanpa kirim

Contoh:
  node wink.js video.mp4
  node wink.js video.mp4 --mode hd --out video_hd.mp4
  node wink.js foto.jpg
  node wink.js foto.jpg --feature old-photo-restore --out restorasi.jpg
  node wink.js foto.jpg --feature super-res --gear 8k --out foto_8k.jpg`);
}

function listFeatures() {
  const rows = Object.entries(FEATURES).map(([key, f]) => ({
    key,
    type: f.type,
    media: f.media,
    title: f.title,
    note: f.note || '',
    gears: f.gears ? Object.keys(f.gears) : undefined,
    aliases: f.aliases || [],
  }));
  console.log(JSON.stringify(rows, null, 2));
}

async function chooseGid(opts) {
  if (opts.gid) return String(opts.gid);
  if (process.env.WINK_GID) return String(process.env.WINK_GID);
  const cached = readCachedGid();
  if (cached) return cached;
  const minted = await mintGid();
  if (minted) {
    cacheGid(minted);
    log(`[wink] gid tamu terdaftar: ${minted}`, opts.quiet);
    return minted;
  }
  const gid = randomGid();
  cacheGid(gid);
  return gid;
}

async function runOne(opts, input) {
  if (!input) throw new Error('input file atau URL wajib diisi');
  let feature = resolveFeature(opts);
  let video;
  let level = opts.level;
  let mode = opts.mode || 'uhd';
  if (level == null) {
    if (MODES[mode]) level = MODES[mode].level;
    else if (!feature && !opts.ops) throw new Error(`mode tidak dikenal: ${mode} (pilihan: ${Object.keys(MODES).join(' | ')})`);
    else level = 1;
  }

  const isUrl = /^https?:\/\//i.test(input);
  let filename;
  let data = null;
  let info = null;

  if (!isUrl) {
    if (!fs.existsSync(input)) throw new Error('file tidak ditemukan: ' + input);
    data = fs.readFileSync(input);
    filename = path.basename(input);
    info = inspectMedia(data);
  } else {
    filename = path.basename(new URL(input).pathname) || 'media';
  }

  if (opts.video === false) video = false;
  else if (opts.video === true) video = true;
  else if (feature) video = feature.media === 'video';
  else if (info && info.kind) video = info.kind === 'video';
  else video = !PHOTO_EXT.test(filename);

  if (feature) {
    if (opts.video === false && feature.media === 'video') throw new Error('feature ini untuk video, bukan foto');
    if (opts.video === true && feature.media === 'photo') throw new Error('feature ini untuk foto, bukan video');
    video = feature.media === 'video';
  }

  const proPhoto = !feature && level === 4 && !video;

  if (isUrl && !/meitudata\.com|meituyun\.com/i.test(input)) {
    log('[wink] mengunduh URL input...', opts.quiet);
    const res = await fetch(input, { signal: AbortSignal.timeout(180000) });
    if (!res.ok) throw new Error('gagal mengunduh URL input: HTTP ' + res.status);
    data = Buffer.from(await res.arrayBuffer());
    info = inspectMedia(data);
    if (opts.video == null && !feature && info.kind) {
      video = info.kind === 'video';
    }
  }

  const client = {
    clientId: WEB_CLIENT_ID,
    signId: SIGN_ID,
    token: resolveToken(opts.token) || null,
    gid: null,
  };
  client.gid = opts.dryRun ? (opts.gid || 'dry-run') : await chooseGid(opts);

  const baseDelivery = {
    feature,
    video,
    level,
    ops: opts.ops,
    proPhoto,
    openDegree: opts.openDegree,
    mediaInfo: opts.mediaInfo,
    j420Trans: opts.j420Trans,
  };

  if (opts.dryRun) {
    const fields = buildDelivery(isUrl ? input : '<uploaded-url>', baseDelivery, info);
    console.log(JSON.stringify({
      dry_run: true,
      input,
      media: video ? 'video' : 'photo',
      feature: feature ? feature.key : null,
      pro_photo: proPhoto,
      level: feature ? null : level,
      upload_type: defaultUploadType(filename, video),
      delivery: fields,
    }, null, 2));
    return null;
  }

  let sourceUrl = input;
  let uploaded = false;
  let uploadedStorage = null;
  if (!isUrl || data) {
    const upType = defaultUploadType(filename, video);
    log(`[wink] upload ${filename} (${upType})...`, opts.quiet);
    const up = await uploadBuffer(data, {
      type: upType,
      filename,
      info,
      accessToken: client.token || undefined,
    });
    sourceUrl = up.url;
    uploaded = true;
    uploadedStorage = up.storage;
    log(`[wink] upload selesai (${up.storage})`, opts.quiet);
  }

  const fields = buildDelivery(sourceUrl, baseDelivery, info);
  log(`[wink] kirim task ${feature ? feature.key : (proPhoto ? 'ai_uhd_photo' : `quality:${level}`)} (${video ? 'video' : 'foto'})...`, opts.quiet);
  const dj = await deliverWithRetry(client, fields, opts);
  const msgId = dj.response && (dj.response.msg_id || dj.response.msgId);
  if (!msgId) throw new Error('server tidak mengembalikan msg_id');
  log(`[wink] msg_id: ${msgId}, menunggu hasil...`, opts.quiet);

  const result = await pollTask(client, msgId, opts);
  const resultUrl = result.media_data;
  if (!resultUrl || !/^https?:\/\//i.test(resultUrl)) throw new Error('hasil tidak berisi URL media: ' + JSON.stringify(result).slice(0, 200));

  let saved = null;
  let bytes = null;
  if (opts.download !== false) {
    const out = opts.out || autoOutputPath(input, feature ? feature.key : (MODES[mode] ? MODES[mode].label : 'result'), resultUrl, '', video);
    const dl = await downloadResult(resultUrl, out);
    saved = path.resolve(out);
    bytes = dl.bytes;
    if (!opts.out) {
      const betterExt = guessExt(resultUrl, dl.contentType, video);
      const wanted = path.resolve(out);
      const actual = wanted.replace(/\.[^.]+$/, '.' + betterExt);
      if (actual !== wanted) {
        try { fs.renameSync(wanted, actual); saved = actual; } catch {}
      }
    }
    log(`[wink] tersimpan: ${saved} (${bytes} bytes)`, opts.quiet);
  }

  return {
    success: true,
    mode: feature ? feature.key : (proPhoto ? 'ai_uhd_photo' : `quality:${level}`),
    media: video ? 'video' : 'photo',
    gid: client.gid,
    msg_id: msgId,
    result_url: resultUrl,
    profile: result.media_profiles || null,
    output: saved,
    bytes,
    uploaded,
    storage: uploadedStorage,
  };
}

async function progressCommand(msgId, opts) {
  if (!msgId) throw new Error('msg_id wajib diisi');
  const client = {
    clientId: WEB_CLIENT_ID,
    signId: SIGN_ID,
    token: resolveToken(opts.token) || null,
    gid: await chooseGid(opts),
  };
  const pollMs = opts.pollMs || 5000;
  const deadline = Date.now() + (opts.timeoutMs || 900000);
  let n = 0;
  while (Date.now() < deadline) {
    await sleep(pollMs);
    n++;
    const q = await api('GET', '/meitu_ai/query', [['msg_id', msgId], ['invoke_from', '1']], client);
    const qj = unwrapResponse(q);
    const r = qj.response || {};
    const snap = {
      poll: n,
      state: r.media_info_list && r.media_info_list.length && r.error_code === 0 ? 'done' : (r.error_code === 29901 ? 'queued' : (r.error_code ? 'failed' : 'running')),
      error_code: r.error_code,
      error_msg: r.error_msg || '',
      alg_ms: (r.duration && r.duration.alg_process_time) || 0,
      result_url: r.media_info_list && r.media_info_list[0] ? r.media_info_list[0].media_data : null,
    };
    log(`[wink] poll ${n}: ${snap.state}${snap.alg_ms ? ` (${snap.alg_ms}ms)` : ''}`, opts.quiet);
    if (snap.state === 'done') {
      console.log(JSON.stringify(snap, null, 2));
      return;
    }
    if (snap.state === 'failed') {
      console.log(JSON.stringify(snap, null, 2));
      throw new Error(`task gagal: ${r.error_code} ${r.error_msg || ''}`);
    }
  }
  throw new Error('timeout menunggu hasil');
}

function ask(rl, question) {
  return new Promise((resolve) => rl.question(question, (a) => resolve(a)));
}

async function interactive(opts) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  try {
    for (;;) {
      const input = (await ask(rl, '\nFile / URL (0 untuk keluar): ')).trim();
      if (!input || input === '0') break;
      const mode = (await ask(rl, 'Mode [uhd/hd/superhd/portrait] (Enter=uhd): ')).trim().toLowerCase() || 'uhd';
      const out = (await ask(rl, 'Simpan ke file (Enter=otomatis): ')).trim();
      try {
        const res = await runOne({ ...opts, mode, out: out || undefined }, input);
        if (res) console.log(JSON.stringify(res, null, 2));
      } catch (e) {
        console.error('[wink] gagal: ' + e.message);
      }
    }
  } finally {
    rl.close();
  }
}

async function main() {
  const { opts, pos } = parseArgs(process.argv.slice(2));
  if (opts.help || pos[0] === 'help') {
    usage();
    return;
  }
  if (pos[0] === 'features') {
    listFeatures();
    return;
  }
  if (pos[0] === 'progress') {
    await progressCommand(pos[1], opts);
    return;
  }
  if (pos[0]) {
    const res = await runOne(opts, pos[0]);
    if (res) console.log(JSON.stringify(res, null, 2));
    return;
  }
  if (process.stdin.isTTY) {
    await interactive(opts);
    return;
  }
  usage();
  process.exitCode = 1;
}

main().catch((e) => {
  console.error('[wink] error: ' + (e && e.message ? e.message : String(e)));
  if (e && e.response) console.error(JSON.stringify(e.response, null, 2));
  process.exit(1);
});
