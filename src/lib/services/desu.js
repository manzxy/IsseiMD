/**
 * DOUJIN DESU SCRAPER — klien lengkap untuk https://doujin.desu.xxx
 *
 * API SPA-nya membalas payload terenkripsi (`_enc_resp_`) dengan key berputar
 * tiap jam yang diturunkan dari salt di bundle JS. Modul ini menurunkan key,
 * mendekripsi payload, dan menormalkan SEMUA bentuk data: listing (terbaru,
 * populer, rating, genre), pencarian, detail manga + chapter, halaman chapter,
 * katalog penuh, sampai unduhan chapter (CBZ / folder / PDF).
 *
 * Semua fungsi mengembalikan data yang sudah dinormalkan dan lengkap
 * (bukan subset), supaya plugin tidak perlu tahu bentuk mentah respons API.
 *
 * Modul murni service: tidak menyentuh socket/DB bot.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const axios = require('axios');

const BASE = 'https://doujin.desu.xxx';
const APP_SECRET = 'dfdf72051dbfdc7d76889ebd31324e74';
const SALT = 'doujindesu-scrapers-cannot-read-this-super-secret-salt-2026-v2';
const WINDOW_MS = 3600000;
const DEVICE_ID = 'dev_node_scraper_0001';
const DEVICE_NAME = 'Linux Node';
const REQUEST_TIMEOUT = 30000;
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const http = axios.create({
  baseURL: BASE,
  timeout: REQUEST_TIMEOUT,
  headers: {
    Accept: 'application/json, text/plain, */*',
    Referer: BASE + '/',
    Origin: BASE,
    'X-App-Secret': APP_SECRET,
    'x-app-secret': APP_SECRET,
    'x-device-id': DEVICE_ID,
    'x-device-name': DEVICE_NAME,
  },
});

/* ───────────────────────── dekripsi API ───────────────────────── */

function deriveKey(seed) {
  const s = `${SALT}_${seed}`;
  let r = 0;
  for (let i = 0; i < s.length; i++) r = ((r << 5) - r + s.charCodeAt(i)) | 0;
  let o = Math.abs(r) || 123456789;
  let out = '';
  for (let i = 0; i < 32; i++) {
    o = (o * 1664525 + 1013904223) % 4294967296;
    out += String.fromCharCode(33 + (o % 93));
  }
  return out;
}

function candidateKeys(now = Date.now()) {
  const win = Math.floor(now / WINDOW_MS);
  return [deriveKey(win), deriveKey(win - 1), deriveKey(win + 1)];
}

function unxor(hex, key) {
  const raw = Buffer.from(hex, 'hex');
  const bytes = Buffer.alloc(raw.length);
  let i = 42;
  for (let x = 0; x < raw.length; x++) {
    const g = raw[x];
    bytes[x] = (g ^ key.charCodeAt(x % key.length) ^ (x * 13) ^ i) & 0xff;
    i = (i + g) % 256;
  }
  return bytes.toString('latin1');
}

function decryptPayload(enc) {
  for (const key of candidateKeys()) {
    try {
      return JSON.parse(decodeURIComponent(unxor(enc, key)));
    } catch (_) {}
  }
  throw new Error('gagal mendekripsi payload (key kedaluwarsa?)');
}

/** GET ke API, dengan retry untuk 429/5xx, lalu dekripsi bila perlu. */
async function apiGet(endpoint, params = {}, { retries = 2 } = {}) {
  const clean = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') clean[k] = v;
  }
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const { data } = await http.get(endpoint, { params: clean });
      if (data && typeof data === 'object' && data._enc_resp_) return decryptPayload(data._enc_resp_);
      return data;
    } catch (err) {
      lastErr = err;
      const status = err.response?.status;
      if (!RETRY_STATUS.has(status) || attempt === retries) throw err;
      await sleep(800 * (attempt + 1));
    }
  }
  throw lastErr;
}

/* ───────────────────────── normalisasi ───────────────────────── */

function normalizeChapter(c) {
  if (!c || !c.id) return null;
  return {
    id: c.id,
    number: c.chapter_number ?? null,
    title: c.title || '',
    views: c.views ?? 0,
    createdAt: c.created_at || null,
    readerUrl: `${BASE}/reader/${c.id}`,
  };
}

function normalizeGenres(list) {
  return (list || [])
    .map((g) => g && g.genres)
    .filter(Boolean)
    .map((g) => ({ name: g.name, slug: g.slug }));
}

function normalizeManga(m) {
  if (!m) return null;
  const chapters = (m.chapters || []).map(normalizeChapter).filter(Boolean)
    .sort((a, b) => (a.number || 0) - (b.number || 0));
  return {
    id: m.id,
    slug: m.slug,
    title: m.title,
    type: m.type,
    status: m.status,
    postStatus: m.post_status || null,
    rating: m.rating ?? null,
    views: m.views ?? 0,
    cover: m.cover_url || null,
    banner: m.banner_url || null,
    description: (m.description || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    altTitles: m.alt_titles || [],
    author: m.author || null,
    artist: m.artist || null,
    serialization: m.serialization || null,
    genres: normalizeGenres(m.manga_genres),
    chapters,
    chapterCount: chapters.length,
    createdAt: m.created_at || null,
    updatedAt: m.updated_at || null,
    url: `${BASE}/manga/${m.slug}`,
  };
}

function normalizeChapterDetail(c) {
  if (!c) return null;
  const pages = c.content_urls || [];
  return {
    id: c.id,
    number: c.chapter_number ?? null,
    title: c.title || '',
    views: c.views ?? 0,
    createdAt: c.created_at || null,
    mangaId: c.manga_id,
    mangaTitle: c.manga_title,
    mangaSlug: c.manga_slug,
    prevId: c.prev_id || null,
    nextId: c.next_id || null,
    downloadLink: c.download_link || null,
    batchLink: c.batch_link || null,
    pages,
    pageCount: pages.length,
  };
}

function normalizeGenre(g) {
  return {
    name: g.name,
    slug: g.slug,
    count: g.manga_count ?? (g._count?.manga_genres || 0),
  };
}

/* ───────────────────────── listing & pencarian ───────────────────────── */

/** Listing bertipe: type = latest | popular | rating | <genre-slug>. */
async function listManga({ type = 'latest', genre, query, page = 1, limit = 10 } = {}) {
  const params = { limit, offset: (page - 1) * limit };
  if (query) params.search = query;
  if (genre) params.genre = genre;
  if (type === 'latest') params.sort = 'latest';
  else if (type === 'popular') { params.sort = 'views'; params.order = 'desc'; }
  else if (type === 'rating') { params.sort = 'rating'; params.order = 'desc'; }
  const list = await apiGet('/api/manga', params);
  return list.map(normalizeManga);
}

const listLatest = (opts = {}) => listManga({ ...opts, type: 'latest' });
const listPopular = (opts = {}) => listManga({ ...opts, type: 'popular' });
const listTopRated = (opts = {}) => listManga({ ...opts, type: 'rating' });
const listByGenre = (slug, opts = {}) => listManga({ ...opts, genre: slug, type: 'popular' });
const searchManga = (query, { limit = 20, offset = 0, sort, order } = {}) =>
  apiGet('/api/manga', { search: query, limit, offset, sort, order }).then((l) => l.map(normalizeManga));

async function getHome(limit = 10) {
  const [latest, popular, rated] = await Promise.all([
    listLatest({ limit }),
    listPopular({ limit }),
    listTopRated({ limit }),
  ]);
  return { latest, popular, rated };
}

async function getGenres() {
  const genres = await apiGet('/api/genres');
  return genres.map(normalizeGenre).sort((a, b) => b.count - a.count);
}

/* ───────────────────────── detail ───────────────────────── */

async function getManga(slug) {
  return normalizeManga(await apiGet(`/api/manga/${slug}`));
}

async function getChapter(chapterId) {
  return normalizeChapterDetail(await apiGet(`/api/chapters/${chapterId}`));
}

/** Satu halaman chapter sebagai Buffer gambar (dengan referer + retry). */
async function getPageImage(chapterId, pageNo = 1) {
  const ch = await getChapter(chapterId);
  if (!ch.pages.length) throw new Error('chapter tanpa gambar');
  if (pageNo < 1 || pageNo > ch.pages.length) throw new Error(`halaman di luar rentang (1-${ch.pages.length})`);
  return fetchImage(ch.pages[pageNo - 1]);
}

/* ───────────────────────── katalog penuh ───────────────────────── */

async function walkCatalog({ maxPages, perPage = 50, delay = 400, onPage } = {}) {
  const all = [];
  for (let page = 1; ; page++) {
    const items = await apiGet('/api/manga', { offset: (page - 1) * perPage, limit: perPage });
    if (!items.length) break;
    all.push(...items.map(normalizeManga));
    if (onPage) onPage(all.length, page);
    if (maxPages && page >= maxPages) break;
    await sleep(delay);
  }
  return all;
}

/* ───────────────────────── unduh chapter ───────────────────────── */

async function pool(items, workers, fn) {
  const results = new Array(items.length);
  let idx = 0;
  await Promise.all(
    Array.from({ length: Math.min(workers, items.length) }, async () => {
      while (idx < items.length) {
        const i = idx++;
        results[i] = await fn(items[i], i);
      }
    })
  );
  return results;
}

async function fetchImage(url, retries = 3) {
  let last;
  for (let a = 0; a < retries; a++) {
    try {
      const { data, status } = await axios.get(url, {
        headers: { Referer: BASE + '/' },
        responseType: 'arraybuffer',
        timeout: 60000,
      });
      if (status === 200) return Buffer.from(data);
      last = `HTTP ${status}`;
    } catch (e) {
      last = e.message;
    }
    await sleep(1000 * (a + 1));
  }
  throw new Error(`gagal unduh gambar (${last})`);
}

async function toJpegPages(images) {
  const sharp = require('sharp');
  const pages = [];
  for (const b of images) {
    const meta = await sharp(b).metadata();
    const isJpeg = meta.format === 'jpeg';
    const data = isJpeg ? b : await sharp(b).jpeg({ quality: 90 }).toBuffer();
    pages.push({ data, width: meta.width, height: meta.height });
  }
  return pages;
}

/** PDF dari halaman JPEG (DCTDecode), tanpa dependensi tambahan. */
function buildPdf(images, pageWidth = 595) {
  const chunks = [];
  const offsets = [];
  let length = 0;
  const push = (b) => { chunks.push(b); length += b.length; };
  push(Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1'));
  const addObj = (parts) => {
    offsets.push(length);
    push(Buffer.from(`${offsets.length} 0 obj\n`));
    for (const p of parts) push(Buffer.isBuffer(p) ? p : Buffer.from(p));
    push(Buffer.from('\nendobj\n'));
  };
  const kids = images.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  addObj(['<< /Type /Catalog /Pages 2 0 R >>']);
  addObj([`<< /Type /Pages /Kids [${kids}] /Count ${images.length} >>`]);
  for (const img of images) {
    const h = Math.round(pageWidth * img.height / img.width);
    const pageId = offsets.length + 1;
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    addObj([`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${h}] ` +
      `/Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`]);
    const content = `q ${pageWidth} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    addObj([`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);
    addObj([`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.data.length} >>\nstream\n`,
      img.data, '\nendstream']);
  }
  const xref = length;
  let x = `xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) x += `${String(off).padStart(10, '0')} 00000 n \n`;
  push(Buffer.from(x));
  push(Buffer.from(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`));
  return Buffer.concat(chunks);
}

/**
 * Unduh satu chapter: semua halaman diambil paralel, lalu ditulis sebagai
 * CBZ (zip), folder gambar, atau PDF. File yang sudah ada dilewati (resume).
 */
async function downloadChapter(chapterId, { outDir = 'downloads', format = 'cbz', workers = 4, slug, number, onProgress } = {}) {
  const ch = await getChapter(chapterId);
  if (!ch.pages.length) return null;
  const folder = path.join(outDir, slug || ch.mangaSlug || 'manga');
  fs.mkdirSync(folder, { recursive: true });
  const base = `ch${String(number ?? ch.number ?? 0).padStart(3, '0')}`;
  const target = format === 'dir' ? path.join(folder, base) : path.join(folder, `${base}.${format}`);
  if (fs.existsSync(target)) return target;
  let done = 0;
  const parts = await pool(ch.pages, workers, async (u) => {
    const buf = await fetchImage(u);
    done++;
    if (onProgress) onProgress(done, ch.pages.length);
    return buf;
  });
  const entries = parts.map((data, i) => ({
    name: `${String(i + 1).padStart(3, '0')}${path.posix.extname(new URL(ch.pages[i]).pathname) || '.jpg'}`,
    data,
  }));
  if (format === 'dir') {
    fs.mkdirSync(target, { recursive: true });
    for (const e of entries) fs.writeFileSync(path.join(target, e.name), e.data);
  } else if (format === 'pdf') {
    fs.writeFileSync(target, buildPdf(await toJpegPages(parts)));
  } else {
    fs.writeFileSync(target, zipStore(entries));
  }
  return target;
}

/* ───────────────────────── zip (CBZ) ───────────────────────── */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zipStore(entries) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name);
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    central.push(ch, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, eocd]);
}

module.exports = {
  // inti
  BASE,
  apiGet,
  decryptPayload,
  deriveKey,
  // listing & pencarian
  listManga,
  listLatest,
  listPopular,
  listTopRated,
  listByGenre,
  searchManga,
  getHome,
  getGenres,
  // detail
  getManga,
  getChapter,
  getPageImage,
  // katalog
  walkCatalog,
  // unduh
  downloadChapter,
  fetchImage,
  toJpegPages,
  buildPdf,
  zipStore,
  crc32,
  // normalisasi
  normalizeManga,
  normalizeChapter,
  normalizeChapterDetail,
  normalizeGenre,
};
