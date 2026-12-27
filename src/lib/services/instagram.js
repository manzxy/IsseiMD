'use strict';

const API = process.env.IG_WEB_API || 'https://saveanything.app/api/search';
const SITE = process.env.IG_WEB_SITE || 'https://saveanything.app';
const BASE = 'https://www.instagram.com';
const MAX_BYTES = 200 * 1024 * 1024;
const TIMEOUT_MS = 60000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

const SHORTCODE_RE = /instagram\.com\/(?:reel|reels|tv|p|igtv)\/([A-Za-z0-9_-]+)/i;

function fmtSize(bytes) {
    if (!bytes) return '-';
    const units = ['B', 'KB', 'MB', 'GB'];
    let n = bytes;
    let i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
}

function extractVideoId(input) {
    const str = String(input || '').trim();
    if (!str) return null;
    if (/^[A-Za-z0-9_-]{5,30}$/.test(str)) return str;
    const m = str.match(SHORTCODE_RE);
    return m ? m[1] : null;
}

function normalizeUrl(input) {
    const id = extractVideoId(input);
    return id ? `${BASE}/reel/${id}/` : null;
}

function absUrl(u) {
    if (!u) return '';
    return /^https?:\/\//i.test(u) ? u : `${SITE}${u.startsWith('/') ? '' : '/'}${u}`;
}

function thumbTarget(u) {
    if (!u) return '';
    try { return new URL(absUrl(u)).searchParams.get('url') || ''; }
    catch { return ''; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn, tries = 3) {
    let last;
    for (let i = 0; i < tries; i++) {
        try { return await fn(); }
        catch (e) {
            last = e;
            if (i < tries - 1) await sleep(1200 * (i + 1));
        }
    }
    throw last;
}

async function search(url) {
    return withRetry(async () => {
        const res = await fetch(API, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': UA,
                'Accept': 'application/json',
                'Origin': SITE,
                'Referer': SITE + '/'
            },
            body: JSON.stringify({ q: url, t: 'media', lang: 'en', v: 'v2' }),
            signal: AbortSignal.timeout(TIMEOUT_MS)
        });
        if (!res.ok) throw new Error(`Layanan web gagal (HTTP ${res.status}).`);
        return await res.json();
    });
}

function normalizeItems(raw) {
    const items = (Array.isArray(raw.media) ? raw.media : []).map((m) => ({
        type: m.type === 'video' ? 'video' : 'image',
        url: absUrl(m.url),
        cdnUrl: m.cdnUrl || '',
        thumb: absUrl(m.thumb),
        filename: m.filename || '',
        source: m
    }));
    const covers = new Set(items.map((i) => thumbTarget(i.source.thumb)).filter(Boolean));
    const media = items.filter((i) => !(i.type === 'image' && covers.has(i.cdnUrl)));
    return { items, media: media.length ? media : items };
}

async function fetchMedia(item) {
    const candidates = [item.cdnUrl, item.url].filter(Boolean);
    let last;
    for (const url of candidates) {
        try {
            const res = await fetch(url, {
                headers: { 'User-Agent': UA, 'Referer': SITE + '/' },
                signal: AbortSignal.timeout(TIMEOUT_MS)
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const panjang = Number(res.headers.get('content-length') || 0);
            if (panjang > MAX_BYTES) throw new Error(`File terlalu besar. Maksimal ${fmtSize(MAX_BYTES)}.`);
            const buffer = Buffer.from(await res.arrayBuffer());
            if (!buffer.length) throw new Error('File kosong.');
            if (buffer.length > MAX_BYTES) throw new Error(`File terlalu besar. Maksimal ${fmtSize(MAX_BYTES)}.`);
            return buffer;
        } catch (e) { last = e; }
    }
    throw new Error(`Gagal mengunduh media: ${last?.message || 'tidak diketahui'}`);
}

async function resolve(input) {
    const url = normalizeUrl(input);
    if (!url) throw new Error('Link Instagram tidak dikenali.');
    const raw = await search(url);
    if (raw.status !== 'ok' || !Array.isArray(raw.media) || !raw.media.length) {
        throw new Error(raw.error || raw.message || 'Media tidak ditemukan. Mungkin privat, dihapus, atau link salah.');
    }
    const { items, media } = normalizeItems(raw);
    const video = media.find((m) => m.type === 'video');
    const first = video || media[0];
    return {
        raw,
        items,
        media,
        url,
        id: extractVideoId(input),
        title: `Instagram Reel — ${extractVideoId(input) || 'Media'}`,
        fileName: first.filename,
        author: '-',
        description: '',
        duration: 0,
        ext: first.type === 'video' ? 'mp4' : 'jpg',
        thumbnail: first.thumb,
        isVideo: Boolean(video),
        count: media.length,
        pick: first
    };
}

async function download(input) {
    const info = await resolve(input);
    const files = [];
    let total = 0;
    for (let i = 0; i < info.media.length; i++) {
        const m = info.media[i];
        const buffer = await fetchMedia(m);
        total += buffer.length;
        if (total > MAX_BYTES) throw new Error(`Total unduhan terlalu besar. Maksimal ${fmtSize(MAX_BYTES)}.`);
        files.push({
            index: i,
            type: m.type,
            ext: m.type === 'video' ? 'mp4' : 'jpg',
            mime: m.type === 'video' ? 'video/mp4' : 'image/jpeg',
            filename: m.filename || `ig-${info.id}-${i + 1}`,
            source: m.cdnUrl,
            buffer,
            filesize: buffer.length
        });
    }
    const primary = files.find((f) => f.type === 'video') || files[0];
    return { ...info, files, totalBytes: total, buffer: primary.buffer, filesize: primary.buffer.length };
}

module.exports = { BASE, SITE, API, extractVideoId, normalizeUrl, fmtSize, resolve, download };
