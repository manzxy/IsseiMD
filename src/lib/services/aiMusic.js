/**
 * AI MUSIC — klien untuk SonivaMusic AI (diadaptasi dari skrip sumber).
 *
 * Modul murni service: tidak menyentuh socket/DB bot. Sesi anonim Firebase
 * disimpan di database/aimusic_session.json (sudah gitignored) dengan mode 0600.
 *
 * Fitur: generate lagu dari deskripsi / lirik, generate lirik, cari lagu
 * (explore), library, detail lagu, job polling, dan download audio.
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const axios = require('axios');

const BASE_URL = 'https://api.sonivamusic.com/musicai/';
const firebaseKey = () => {
  const key = process.env.FIREBASE_API_KEY || '';
  if (!key) throw new Error('FIREBASE_API_KEY belum diisi di .env');
  return key;
};
const firebaseSignupUrl = () => `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${firebaseKey()}`;
const firebaseRefreshUrl = () => `https://securetoken.googleapis.com/v1/token?key=${firebaseKey()}`;
const APP_VERSION = '2.0.3';
const VERSION_CODE = '146';
const USER_AGENT = 'SonivaMusic/2.0.3 (build:146; Android 14; Google Pixel 7)';
const SESSION_PATH = path.join(__dirname, '..', '..', '..', 'database', 'aimusic_session.json');
const REQUEST_TIMEOUT = 120000;
const TOKEN_MARGIN_MS = 5 * 60 * 1000;
const DEFAULT_POLL_INTERVAL_MS = 5000;
const DEFAULT_POLL_TIMEOUT_MS = 10 * 60 * 1000;

const GENRES = [
  'Pop', 'Rap', 'Rock', 'EDM', 'R&B', 'Hip-hop', 'Country', 'Latin', 'K-Pop',
  'Classical', 'Jazz', 'Reggae', 'Indie', 'House', 'Afro House', 'Folk', 'Trance',
  'Dance', 'Soul', 'Blues', 'Metal', 'Funk', 'Downtempo', 'Electro Pop',
  'Electro Techno', 'Electronic Grunge', 'Celtic', 'Jungle', 'Electro-Classical',
  'Acoustic', 'Dubstep', 'Disco', 'Trap', 'Drum’n’bass', 'Salsa', 'Tango',
  'Deathcore', 'Blues Rock', 'Gospel', 'Drill', 'Phonk', 'Afrobeats', 'Punk',
  'Amapiano', 'Hardstyle', 'Reggaeton', 'Dancehall', 'Emo', 'Alternative',
  'Schlager', 'Manele', 'Sertanejo', 'Pagode', 'Corrido', 'Corrido Tumbado',
  'Banda', 'Forró', 'Samba', 'Bachata', 'Cumbia', 'Norteño', 'Mariachi',
  'Arrocha', 'Piseiro', 'Zouk', 'Kizomba', 'Kompa',
];

const MOODS = [
  'Happy', 'Romantic', 'Uplifting', 'Motivational', 'Joyful', 'Melancholic',
  'Confident', 'Productivity', 'Dreamy', 'Depressive', 'Chill', 'Hype', 'Slow',
  'Dark', 'Nostalgic', 'Passionate', 'Spiritual', 'Whimsical', 'Eclectic',
  'Emotion', 'Hard', 'Lyrical', 'Magical', 'Cinematic', 'Anime',
];

const VOCAL_GENDERS = ['female', 'male'];
const RECORD_TYPES = ['studio', 'live'];
const SEARCH_TYPES = {
  popular: 'popular', populer: 'popular', recent: 'recent', new: 'recent', baru: 'recent',
  trending: 'trending', clips: 'clips', clip: 'clips', klip: 'clips'
};

const GENRE_ALIASES = {
  'hip hop': 'Hip-hop', hiphop: 'Hip-hop', rnb: 'R&B', 'r and b': 'R&B', kpop: 'K-Pop',
  'drum and bass': 'Drum’n’bass', 'drum n bass': 'Drum’n’bass', dnb: 'Drum’n’bass',
  'electro classical': 'Electro-Classical', afrobeat: 'Afrobeats', 'afro beats': 'Afrobeats'
};
const MOOD_ALIASES = {
  energetic: 'Hype', energy: 'Hype', focus: 'Productivity',
  relaxing: 'Chill', relax: 'Chill', sedih: 'Melancholic', senang: 'Happy',
  santai: 'Chill', romantis: 'Romantic', epik: 'Cinematic', anime: 'Anime'
};

/* ── tanda tangan permintaan (dari skrip sumber) ── */
const XOR_KEY = Buffer.from('3a1c2ou68jox9dlj3v', 'utf8');
const IBJ_A = Buffer.from([94, 86, 68, 22, 67, 88, 1, 95, 13, 82, 30, 72, 8, 8, 91, 1]);
const IBJ_B = Buffer.from([94, 81, 94, 10, 92, 28, 71, 87, 78, 2, 9, 10, 72, 14, 92, 27, 92, 14, 4, 15]);
const IBJ_C = Buffer.from([85, 86, 4, 1, 84, 89, 71, 82, 12, 95, 90, 27, 8, 83, 13, 94]);
const FI0_B = Buffer.from([5, 88, 1, 80, 2, 87, 23, 83, 8, 94, 10, 26, 12, 7, 9, 94]);
const X2J_A = Buffer.from([
  91, 189, 83, 100, 202, 30, 78, 248, 167, 214, 46, 109, 31, 18, 118, 56,
  3, 215, 108, 125, 214, 1, 176, 251, 43, 211, 69, 68, 27, 120, 183, 92,
  219, 170, 156, 223, 64, 57, 28, 35, 230, 143, 225, 5, 31, 44, 249, 107,
  175, 37, 108, 238, 236, 181, 1, 199, 78, 36, 96, 142, 82, 123, 154, 72,
]);

function xorWithKey(input) {
  const out = Buffer.alloc(input.length);
  for (let i = 0; i < input.length; i += 1) out[i] = input[i] ^ XOR_KEY[i % XOR_KEY.length];
  return out;
}
function deriveKey(encrypted) {
  const source = xorWithKey(IBJ_A).toString('utf8') + xorWithKey(IBJ_B).toString('utf8') + 'com.sonivamusic.ai';
  const digest = crypto.createHash('sha512').update(source, 'utf8').digest();
  const key = Buffer.alloc(encrypted.length);
  for (let i = 0; i < encrypted.length; i += 1) key[i] = encrypted[i] ^ digest[i];
  return key;
}
const SIGNING_KEY = deriveKey(X2J_A);
const SIGNATURE_SALT = xorWithKey(FI0_B).toString('utf8') + xorWithKey(IBJ_C).toString('utf8');

/* ── sesi ── */
let session = loadSession();
let ensurePromise = null;

function loadSession() {
  try { return JSON.parse(fs.readFileSync(SESSION_PATH, 'utf8')); } catch { return {}; }
}
function saveSession() {
  try {
    fs.mkdirSync(path.dirname(SESSION_PATH), { recursive: true });
    fs.writeFileSync(SESSION_PATH, JSON.stringify(session, null, 2), { mode: 0o600 });
    fs.chmodSync(SESSION_PATH, 0o600);
  } catch { /* sesi bisa ditulis ulang saat berikutnya */ }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function normalizeLabel(v) {
  return String(v).trim().toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ');
}
function resolveOption(value, list, aliases, name) {
  const target = normalizeLabel(value);
  if (aliases[target]) return aliases[target];
  const found = list.find((item) => normalizeLabel(item) === target);
  if (found) return found;
  throw new Error(`Invalid ${name} "${value}". Valid: ${list.join(', ')}`);
}
const resolveGenre = (v) => resolveOption(v || 'Pop', GENRES, GENRE_ALIASES, 'genre');
const resolveMood = (v) => resolveOption(v || 'Happy', MOODS, MOOD_ALIASES, 'mood');
function resolveVocalGender(v) {
  const t = String(v || 'female').trim().toLowerCase();
  if (VOCAL_GENDERS.includes(t)) return t;
  throw new Error(`Invalid vocal gender "${v}". Valid: ${VOCAL_GENDERS.join(', ')}`);
}
function resolveRecordType(v) {
  const t = String(v || 'studio').trim().toLowerCase();
  if (RECORD_TYPES.includes(t)) return t;
  throw new Error(`Invalid record type "${v}". Valid: ${RECORD_TYPES.join(', ')}`);
}

async function firebaseSignUp() {
  const r = await axios.post(firebaseSignupUrl(), { returnSecureToken: true }, {
    headers: { 'Content-Type': 'application/json' }, timeout: 30000, validateStatus: () => true
  });
  if (r.status >= 400) throw new Error(`Firebase sign-up failed: ${r.data?.error?.message || JSON.stringify(r.data)}`);
  const d = r.data;
  session.id_token = d.idToken;
  session.refresh_token = d.refreshToken;
  session.firebase_uid = d.localId;
  session.token_expires_at = Date.now() + Number(d.expiresIn || 3600) * 1000;
  session.bound = false;
  saveSession();
}

async function refreshFirebase() {
  if (!session.refresh_token) throw new Error('Firebase refresh token missing');
  const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: session.refresh_token }).toString();
  const r = await axios.post(firebaseRefreshUrl(), body, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 30000, validateStatus: () => true
  });
  if (r.status >= 400) throw new Error(`Firebase refresh failed: ${r.data?.error?.message || JSON.stringify(r.data)}`);
  const d = r.data;
  session.id_token = d.id_token || d.idToken;
  session.refresh_token = d.refresh_token || d.refreshToken || session.refresh_token;
  session.firebase_uid = d.user_id || session.firebase_uid;
  session.token_expires_at = Date.now() + Number(d.expires_in || d.expiresIn || 3600) * 1000;
  saveSession();
}

function buildHeaders(messageId, timestamp, signature) {
  const h = {
    'User-Agent': USER_AGENT,
    'X-Device-ID': session.device_id,
    'X-Request-Time': timestamp,
    'X-Message-ID': messageId,
    'X-Platform': 'android',
    'X-App-Version': APP_VERSION,
    'X-Version-Code': VERSION_CODE,
    'X-Signature-ID': signature,
    'X-Request-ID': signature,
    'Accept-Language': 'en-US',
    'Content-Type': 'application/json'
  };
  if (session.id_token) h.Authorization = `Bearer ${session.id_token}`;
  return h;
}

async function signedRequest(method, endpoint, body, retry = true) {
  const messageId = crypto.randomUUID();
  const timestamp = String(Date.now());
  const signature = crypto.createHmac('sha256', SIGNING_KEY)
    .update(messageId + SIGNATURE_SALT + session.device_id + timestamp, 'utf8')
    .digest('base64');
  const r = await axios.request({
    method,
    url: BASE_URL + endpoint,
    data: body,
    headers: buildHeaders(messageId, timestamp, signature),
    timeout: REQUEST_TIMEOUT,
    validateStatus: () => true
  });
  if (r.status === 401 && retry) {
    try { await refreshFirebase(); } catch { await firebaseSignUp(); }
    return signedRequest(method, endpoint, body, false);
  }
  if (r.status >= 400) {
    const data = r.data;
    const detail = typeof data === 'string' ? data : JSON.stringify(data);
    const code = data && (data.error_code || data.error || data.message);
    const err = new Error(`${method} ${endpoint} HTTP ${r.status}${code ? ` (${code})` : ''}: ${detail}`);
    err.status = r.status;
    err.data = data;
    throw err;
  }
  return r.data;
}

async function bindIdentity(force = false) {
  if (!force && session.bound) return;
  await signedRequest('POST', 'v2/identity/bind', { legacy_user_id: session.user_id });
  session.bound = true;
  saveSession();
}

async function ensureSessionInternal() {
  if (!session.device_id) { session.device_id = crypto.randomUUID(); saveSession(); }
  if (!session.id_token || !session.refresh_token) await firebaseSignUp();
  else if (Date.now() >= Number(session.token_expires_at || 0) - TOKEN_MARGIN_MS) {
    try { await refreshFirebase(); } catch { await firebaseSignUp(); }
  }
  if (!session.user_id) {
    const d = await signedRequest('POST', 'v2/register', { device_id: session.device_id });
    session.user_id = d.user_id;
    session.referral_code = d.referral_code;
    session.bound = false;
    saveSession();
  }
  if (!session.bound) await bindIdentity();
}

function ensureSession() {
  if (!ensurePromise) ensurePromise = ensureSessionInternal().finally(() => { ensurePromise = null; });
  return ensurePromise;
}

async function apiRequest(method, endpoint, body, options = {}) {
  await ensureSession();
  try {
    return await signedRequest(method, endpoint, body);
  } catch (err) {
    const code = err.data && err.data.error_code;
    if (code === 'bind_required' && !options.rebound) {
      await bindIdentity(true);
      return apiRequest(method, endpoint, body, { ...options, rebound: true });
    }
    throw err;
  }
}

/* ── API publik ── */
function buildSongPayload(o = {}) {
  return {
    mood: resolveMood(o.mood), genre: resolveGenre(o.genre),
    has_vocal: o.instrumental ? false : o.hasVocal !== false,
    vocal_gender: resolveVocalGender(o.vocalGender || o.vocal_gender),
    record_type: resolveRecordType(o.recordType || o.record_type),
    is_dual_song_enabled: Boolean(o.isDualSongEnabled ?? o.is_dual_song_enabled ?? o.dual ?? false)
  };
}

async function getUserInfo() {
  await ensureSession();
  return apiRequest('GET', `v2/users/${session.user_id}/info`);
}

async function generateLyrics(prompt, o = {}) {
  const content = String(prompt || o.content || '').trim();
  if (!content) throw new Error('prompt wajib diisi');
  return apiRequest('POST', 'v2/lyrics/generate', { task: o.task || 'askai', content });
}

async function createSongFromDescription(o = {}) {
  const description = String(o.description || o.desc || o.prompt || '').trim();
  if (!description) throw new Error('description wajib diisi');
  const payload = buildSongPayload(o);
  payload.prompt = description;
  await ensureSession();
  const job = await apiRequest('POST', `v2/users/${session.user_id}/songs/prompt`, payload);
  if (o.wait === false) return job;
  return waitForJob(job.job_id, o);
}

async function createSongFromLyrics(o = {}) {
  const lyrics = String(o.lyrics || '').trim();
  const title = String(o.title || '').trim();
  if (!lyrics) throw new Error('lyrics wajib diisi');
  if (!title) throw new Error('title wajib diisi');
  const payload = buildSongPayload(o);
  payload.lyrics = lyrics;
  payload.title = title;
  await ensureSession();
  const job = await apiRequest('POST', `v2/users/${session.user_id}/songs/lyrics`, payload);
  if (o.wait === false) return job;
  return waitForJob(job.job_id, o);
}

async function getSongDetails(songId) {
  if (!songId) throw new Error('songId wajib diisi');
  return apiRequest('GET', `v2/songs/${songId}/details`);
}
async function getSongJob(jobId) {
  if (!jobId) throw new Error('jobId wajib diisi');
  return apiRequest('GET', `v2/songs/${jobId}`);
}

async function waitForJob(jobId, o = {}) {
  if (!jobId) throw new Error('jobId wajib diisi');
  const intervalMs = o.intervalMs || DEFAULT_POLL_INTERVAL_MS;
  const timeoutMs = o.timeoutMs || DEFAULT_POLL_TIMEOUT_MS;
  const start = Date.now();
  for (;;) {
    const job = await getSongJob(jobId);
    if (typeof o.onProgress === 'function') o.onProgress(job);
    const st = String(job.status || '').toLowerCase();
    if (st === 'complete') {
      const ids = [job.id, job.variant_id].filter(Boolean);
      if (!ids.length) throw new Error(`Job ${jobId} selesai tanpa song id`);
      const songs = [];
      for (const id of ids) {
        try { songs.push(await getSongDetails(id)); }
        catch (e) { songs.push({ id, error: e.message }); }
      }
      return { job, songs };
    }
    if (['error', 'failed', 'cancelled', 'canceled'].includes(st)) {
      throw new Error(`Generasi gagal (${st}): ${job.error_message || job.error_type || 'unknown'}`);
    }
    if (Date.now() - start > timeoutMs) throw new Error(`Timeout menunggu job ${jobId} (status: ${job.status})`);
    await sleep(intervalMs);
  }
}

function buildSearchQuery(o = {}) {
  const page = Number(o.page || 1), limit = Number(o.limit || 20);
  if (!Number.isInteger(page) || page < 1) throw new Error('page harus integer positif');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('limit 1–100');
  return { page, limit };
}
async function search(type, o = {}) {
  const kind = SEARCH_TYPES[String(type || '').trim().toLowerCase()];
  if (!kind) throw new Error(`Search type invalid "${type}". Pilih: popular, recent, trending, clips`);
  const { page, limit } = buildSearchQuery(o);
  const p = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (kind === 'popular' || kind === 'trending') p.set('range', o.range || 'week');
  return apiRequest('GET', `v2/explore/${kind}?${p.toString()}`);
}
async function searchAll(o = {}) {
  const out = {};
  await Promise.all(['popular', 'recent', 'trending', 'clips'].map(async (k) => { out[k] = await search(k, o); }));
  return out;
}
async function getLibrary(o = {}) {
  const { page, limit } = buildSearchQuery(o);
  const p = new URLSearchParams({
    page: String(page), limit: String(limit),
    sortAsc: String(Boolean(o.sortAsc ?? o.sort_asc ?? false)), q: String(o.q || '')
  });
  await ensureSession();
  return apiRequest('GET', `v2/users/${session.user_id}/library?${p.toString()}`);
}

/* ── helper tampilan & audio ── */
function pickAudioUrl(d = {}) {
  const candidates = [
    d.audio_url, d.audioUrl, d.audio, d.url, d.file_url, d.fileUrl, d.download_url, d.downloadUrl,
    d.stream_url, d.streamUrl, d.media_url, d.mediaUrl,
    d.media?.url, d.media?.audio_url, d.file?.url, d.audio_file?.url, d.source?.url
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && /^https?:\/\//i.test(c)) return c;
    if (c && typeof c === 'object' && typeof c.url === 'string' && /^https?:\/\//i.test(c.url)) return c.url;
  }
  return null;
}
function songInfo(d = {}) {
  return {
    id: d.id || d.song_id || '',
    title: d.title || d.name || 'Untitled',
    artist: d.artist || d.artist_name || d.author || d.creator?.display_name || d.creator?.username || '-',
    duration: d.duration || d.length || null,
    image: d.cover_url || d.image_url || d.thumbnail || d.cover || null,
    audio: pickAudioUrl(d)
  };
}
async function downloadAudio(url) {
  if (!url || !/^https?:\/\//i.test(url)) throw new Error('URL audio tidak valid');
  const r = await axios.get(url, { responseType: 'arraybuffer', timeout: 120000, validateStatus: () => true });
  if (r.status >= 400) throw new Error(`Gagal download audio (HTTP ${r.status})`);
  const buf = Buffer.from(r.data);
  if (!buf.length) throw new Error('Audio kosong');
  return buf;
}
function sessionSummary() {
  return {
    device_id: session.device_id, firebase_uid: session.firebase_uid, user_id: session.user_id,
    referral_code: session.referral_code, bound: Boolean(session.bound),
    token_expires_at: session.token_expires_at, has_refresh_token: Boolean(session.refresh_token)
  };
}

module.exports = {
  GENRES, MOODS, VOCAL_GENDERS, RECORD_TYPES, SEARCH_TYPES, SESSION_PATH,
  getUserInfo, generateLyrics, createSongFromDescription, createSongFromLyrics,
  getSongDetails, getSongJob, waitForJob, search, searchAll, getLibrary,
  pickAudioUrl, songInfo, downloadAudio, sessionSummary
};
