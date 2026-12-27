/**
 * KOMIKTAP SCRAPER — klien lengkap untuk https://komiktap.info
 *
 * Situs WordPress (tema Madara/mangareader). Modul ini mengambil dan
 * menormalkan: halaman depan, pencarian, daftar genre + isi genre, detail
 * manga (judul, cover, deskripsi, genre, status/tipe/author/artist/rilis,
 * rating, dan SEMUA chapter), halaman chapter (daftar gambar dari konfigurasi
 * `ts_reader.run`), enumerasi katalog dari sitemap, serta unduh chapter
 * (CBZ / folder / PDF).
 *
 * Modul murni service: tidak menyentuh socket/DB bot.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const axios = require('axios');
const cheerio = require('cheerio');
const { buildPdf, toJpegPages, zipStore } = require('./desu');

const BASE = 'https://komiktap.info';
const REQUEST_TIMEOUT = 30000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const http = axios.create({
  baseURL: BASE,
  timeout: REQUEST_TIMEOUT,
  headers: {
    'User-Agent': UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    Referer: BASE + '/',
  },
});

/* ───────────────────────── inti ───────────────────────── */

async function fetchHtml(url, { retries = 2 } = {}) {
  let last;
  for (let a = 0; a <= retries; a++) {
    try {
      const { data } = await http.get(url);
      return data;
    } catch (err) {
      last = err;
      const st = err.response?.status;
      if (![429, 500, 502, 503, 504].includes(st) || a === retries) throw err;
      await sleep(800 * (a + 1));
    }
  }
  throw last;
}

const load = async (url) => cheerio.load(await fetchHtml(url));

const abs = (u) => (!u ? null : u.startsWith('http') ? u : BASE + (u.startsWith('/') ? '' : '/') + u);

function slugOf(url) {
  const seg = String(url).replace(/\/+$/, '').split('/').filter(Boolean);
  const i = seg.indexOf('manga');
  return i >= 0 ? seg[i + 1] : seg[seg.length - 1];
}

/* ───────────────────────── kartu & listing ───────────────────────── */

function parseCard($, el) {
  const a = $(el).find('a[href]').first();
  const href = abs(a.attr('href'));
  if (!href || !/\/manga\//.test(href)) return null;
  const img = $(el).find('img').first();
  const cover = abs(img.attr('src') || img.attr('data-src') || img.attr('data-lazy-src'));
  const title = ($(el).find('.tt').text() || a.attr('title') || img.attr('alt') || '').trim();
  const chapters = $(el).find('.epxs, .chapter').first().text().trim() || null;
  const rating = $(el).find('.numscore, .score').first().text().trim() || null;
  return { slug: slugOf(href), title, url: href, cover, latestChapter: chapters, rating: rating || null };
}

function parseCards($) {
  const out = [];
  const seen = new Set();
  $('.listupd .bs .bsx, .listupd .bsx, .bixbox .bs .bsx').each((_, el) => {
    const c = parseCard($, el);
    if (c && !seen.has(c.slug)) { seen.add(c.slug); out.push(c); }
  });
  return out;
}

const getHome = async () => parseCards(await load('/'));

const searchManga = async (query) => {
  const $ = await load(`/?s=${encodeURIComponent(query)}`);
  return parseCards($);
};

/* ───────────────────────── genre ───────────────────────── */

async function getGenres() {
  const $ = await load('/genres/');
  const out = [];
  const seen = new Set();
  $('a[href*="/genres/"]').each((_, el) => {
    const href = abs($(el).attr('href'));
    const slug = href?.replace(/\/+$/, '').split('/').pop();
    if (!slug || slug === 'genres' || seen.has(slug)) return;
    seen.add(slug);
    out.push({ name: $(el).text().trim() || slug, slug, url: href });
  });
  return out;
}

async function listByGenre(slug, page = 1) {
  const $ = await load(page > 1 ? `/genres/${slug}/page/${page}/` : `/genres/${slug}/`);
  return parseCards($);
}

/* ───────────────────────── detail manga ───────────────────────── */

const META_KEYS = ['Status', 'Type', 'Author', 'Artist', 'Released', 'Serialization'];

function parseMeta($) {
  const meta = {};
  $('td').each((_, td) => {
    const label = $(td).text().trim();
    if (!META_KEYS.includes(label)) return;
    const val = $(td).next('td').text().trim();
    if (val) meta[label] = val;
  });
  return {
    status: meta.Status || null,
    type: meta.Type || null,
    author: meta.Author || null,
    artist: meta.Artist || null,
    released: meta.Released || null,
    serialization: meta.Serialization || null,
  };
}

function parseChapters($) {
  const out = [];
  const seen = new Set();
  $('.eph-num a[href]').each((_, el) => {
    const href = abs($(el).attr('href'));
    if (!href || seen.has(href)) return;
    seen.add(href);
    const label = $(el).find('.chapternum').text().replace(/\s+/g, ' ').trim();
    const date = $(el).find('.chapterdate').text().trim() || null;
    const num = parseFloat((label.match(/chapter\s*([\d.]+)/i) || [])[1]);
    out.push({
      title: label || null,
      number: Number.isFinite(num) ? num : null,
      date,
      url: href,
    });
  });
  return out;
}

async function getManga(slugOrUrl) {
  const url = /^https?:/.test(slugOrUrl)
    ? slugOrUrl
    : `${BASE}/manga/${String(slugOrUrl).replace(/^\/+|\/+$/g, '')}/`;
  const $ = await load(url);
  const title = $('h1').first().text().trim() || $('title').text().replace(/\s*[|–-]\s*Komiktap.*$/i, '').trim();
  const cover = abs(
    $('div[itemprop="image"] img').attr('src') ||
    $('.thumb img').first().attr('src') ||
    $('img.wp-post-image').first().attr('src')
  );
  const description = ($('div[itemprop="description"]').text() || $('.entry-content p').first().text() || '')
    .replace(/\s+/g, ' ').trim();
  const genres = [];
  const seenG = new Set();
  $('a[href*="/genres/"]').each((_, el) => {
    const g = abs($(el).attr('href'))?.replace(/\/+$/, '').split('/').pop();
    if (!g || g === 'genres' || seenG.has(g)) return;
    seenG.add(g);
    genres.push({ name: $(el).text().trim() || g, slug: g });
  });
  const altTitles = ($('.alternative, .seriestualt').text() || '').trim();
  const chapters = parseChapters($);
  return {
    slug: slugOf(url),
    title,
    url,
    cover,
    description,
    altTitles,
    genres,
    ...parseMeta($),
    rating: parseFloat($('.score, .numscore, [itemprop="ratingValue"]').first().text()) || null,
    chapters,
    chapterCount: chapters.length,
    latestChapter: chapters[0]?.title || null,
  };
}

/* ───────────────────────── chapter ───────────────────────── */

function tsReaderConfig(html) {
  const m = html.match(/ts_reader\.run\((\{[\s\S]*?\})\);?\s*<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

async function getChapter(url) {
  const html = await fetchHtml(url);
  const $ = cheerio.load(html);
  const cfg = tsReaderConfig(html);
  const sources = (cfg?.sources || []).map((s) => ({
    source: s.source || null,
    images: (s.images || []).filter(Boolean),
  }));
  const pages = [...new Set(sources.flatMap((s) => s.images))];
  return {
    url,
    title: $('h1').first().text().trim() || $('title').text().trim(),
    postId: cfg?.post_id ?? null,
    prevUrl: cfg?.prevUrl || null,
    nextUrl: cfg?.nextUrl || null,
    sources,
    pages,
    pageCount: pages.length,
  };
}

/* ───────────────────────── katalog ───────────────────────── */

/** Semua URL manga dari manga-sitemap*.xml (enumerasi lengkap). */
async function* walkCatalogUrls(sitemapCount = null) {
  const index = await fetchHtml('/sitemap.xml');
  const maps = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((m) => m[1])
    .filter((u) => /manga-sitemap\d*\.xml$/.test(u));
  const targets = sitemapCount ? maps.slice(0, sitemapCount) : maps;
  for (const sm of targets) {
    const xml = await fetchHtml(sm);
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      const u = m[1];
      if (/\/manga\/[^/]+\/?$/.test(u)) yield u;
    }
    await sleep(150);
  }
}

/* ───────────────────── cache hasil per chat ───────────────────── */

/**
 * Menyimpan daftar terakhir per chat supaya user bisa memilih dengan nomor
 * (`.komik 2`) tanpa mengetik ulang judul/slug. Sama seperti pola di anime.js.
 */
const resultCache = new Map();
const RESULT_TTL = 30 * 60 * 1000;

function remember(chatId, items) {
  if (!chatId || !Array.isArray(items) || !items.length) return;
  if (resultCache.size > 500) resultCache.delete(resultCache.keys().next().value);
  resultCache.set(chatId, { items, at: Date.now() });
}

function recall(chatId) {
  const r = resultCache.get(chatId);
  if (!r) return null;
  if (Date.now() - r.at > RESULT_TTL) { resultCache.delete(chatId); return null; }
  return r.items;
}

/* ───────────────────────── unduh chapter ───────────────────────── */

async function fetchImage(url, retries = 3) {
  let last;
  for (let a = 0; a < retries; a++) {
    try {
      const { data, status } = await axios.get(url, {
        headers: { Referer: BASE + '/', 'User-Agent': UA },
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

/** Unduh chapter (URL halaman) → PDF / CBZ / folder. Resume: file yang ada dilewati. */
async function downloadChapter(url, { outDir = 'downloads', format = 'pdf', workers = 4, onProgress } = {}) {
  const ch = await getChapter(url);
  if (!ch.pages.length) return null;
  const mangaTitle = ch.title.replace(/\s*chapter\s*[\d.]+.*$/i, '').trim() || 'komiktap';
  const chLabel = (ch.title.match(/chapter\s*[\d.]+/i) || ['chapter'])[0].replace(/\s+/g, '_');
  const folder = path.join(outDir, mangaTitle.replace(/[\\/:*?"<>|\r\n]+/g, '_').slice(0, 80));
  fs.mkdirSync(folder, { recursive: true });
  const target = format === 'dir' ? path.join(folder, chLabel) : path.join(folder, `${chLabel}.${format}`);
  if (fs.existsSync(target)) return target;
  let done = 0;
  const parts = await pool(ch.pages, workers, async (u) => {
    const b = await fetchImage(u);
    done++;
    if (onProgress) onProgress(done, ch.pages.length);
    return b;
  });
  const entries = parts.map((data, i) => ({
    name: `${String(i + 1).padStart(3, '0')}${path.posix.extname(new URL(ch.pages[i]).pathname) || '.jpg'}`,
    data,
  }));
  if (format === 'dir') {
    fs.mkdirSync(target, { recursive: true });
    for (const e of entries) fs.writeFileSync(path.join(target, e.name), e.data);
  } else if (format === 'cbz') {
    fs.writeFileSync(target, zipStore(entries));
  } else {
    fs.writeFileSync(target, buildPdf(await toJpegPages(parts)));
  }
  return target;
}

module.exports = {
  BASE,
  fetchHtml,
  getHome,
  searchManga,
  getGenres,
  listByGenre,
  getManga,
  getChapter,
  walkCatalogUrls,
  downloadChapter,
  fetchImage,
  slugOf,
  remember,
  recall,
};
