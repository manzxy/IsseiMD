const axios = require('axios');

const BASE_URL = 'https://id.pinterest.com';
const RESOURCE_BASE = `${BASE_URL}/resource`;
const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

let sessionCookies = '';
let csrfToken = '';

async function ensureSession(force = false) {
    if (!force && sessionCookies && csrfToken) return;
    const res = await axios.get(BASE_URL, {
        headers: { 'User-Agent': DEFAULT_UA },
        timeout: 15000,
        validateStatus: () => true
    });
    const jar = {};
    for (const raw of res.headers['set-cookie'] || []) {
        const pair = String(raw).split(';')[0];
        const at = pair.indexOf('=');
        if (at > 0) jar[pair.slice(0, at).trim()] = pair.slice(at + 1).trim();
    }
    sessionCookies = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    csrfToken = jar.csrftoken || '';
}

async function resource(name, options, sourceUrl, handler) {
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
        await ensureSession(attempt > 0);
        const params = new URLSearchParams({
            source_url: sourceUrl,
            data: JSON.stringify({ options, context: {} })
        });
        const res = await axios.get(`${RESOURCE_BASE}/${name}/get/?${params.toString()}`, {
            headers: {
                'User-Agent': DEFAULT_UA,
                'Accept': 'application/json, text/javascript, */*, q=0.01',
                'X-Requested-With': 'XMLHttpRequest',
                'X-CSRFToken': csrfToken,
                'X-Pinterest-AppState': 'active',
                'X-Pinterest-PWS-Handler': handler,
                'Referer': `${BASE_URL}${sourceUrl}`,
                'Cookie': sessionCookies
            },
            timeout: 25000,
            validateStatus: () => true
        });
        const body = res.data?.resource_response;
        if (res.status === 200 && body?.status === 'success') return body;
        const message = body?.error?.message || (res.status !== 200 ? `HTTP ${res.status}` : 'Pinterest menolak permintaan');
        lastError = new Error(message);
        lastError.status = body?.error?.http_status || res.status;
        if (lastError.status !== 403 && lastError.status !== 401) break;
    }
    throw lastError;
}

const NUMERIC_ID = /^\d+$/;
const OPAQUE_ID = /^[A-Za-z0-9_-]{10,}$/;
const PIN_PATH = /\/pin\/([A-Za-z0-9_-]{6,})/;

const isNumericId = (v) => NUMERIC_ID.test(String(v ?? '').trim());
const isOpaqueId = (v) => {
    const s = String(v ?? '').trim();
    return !NUMERIC_ID.test(s) && OPAQUE_ID.test(s);
};

async function extractPinId(input) {
    if (typeof input !== 'string' || !input.trim()) throw new Error('URL atau ID pin diperlukan');
    const clean = input.trim();
    if (isNumericId(clean) || isOpaqueId(clean)) return clean;
    if (/pin\.it\//i.test(clean)) {
        const res = await axios.get(clean, {
            headers: { 'User-Agent': DEFAULT_UA },
            timeout: 15000,
            maxRedirects: 10,
            validateStatus: () => true
        });
        const finalUrl = res.request?.res?.responseUrl || res.request?._redirectable?._currentUrl || '';
        const hit = finalUrl.match(PIN_PATH) || String(res.data || '').match(PIN_PATH);
        if (hit) return hit[1];
    }
    const hit = clean.match(PIN_PATH);
    if (hit) return hit[1];
    throw new Error('Tidak bisa membaca ID pin dari input itu');
}

function mapPin(p) {
    const images = p.images || {};
    const image = images.orig?.url || images['736x']?.url || images['564x']?.url;
    if (!p?.id || !image) return null;
    const isGif = /\.gif(\?|$)/i.test(image);
    const isVideo = Boolean(p.is_video || p.videos);
    return {
        id: p.id,
        title: String(p.title || p.grid_title || p.seo_alt_text || p.description || '').trim().slice(0, 200),
        description: String(p.description || '').trim(),
        url: `${BASE_URL}/pin/${p.id}/`,
        type: isVideo ? 'video' : isGif ? 'gif' : 'image',
        isVideo,
        isGif,
        image,
        thumbnail: images['236x']?.url || image,
        width: images.orig?.width || null,
        height: images.orig?.height || null
    };
}

async function search(query, options = {}) {
    if (typeof query !== 'string' || !query.trim()) throw new Error('Query pencarian diperlukan');
    const q = query.trim();
    const scope = options.scope || 'pins';
    const bookmarks = Array.isArray(options.bookmarks) ? options.bookmarks : [];
    const sourceUrl = `/search/${scope}/?q=${encodeURIComponent(q)}`;
    const body = await resource('BaseSearchResource', {
        query: q,
        scope,
        page_size: options.pageSize || 25,
        bookmarks
    }, sourceUrl, `www/search/${scope}.js`);

    const seen = new Set();
    const results = [];
    for (const raw of body?.data?.results || []) {
        const pin = mapPin(raw);
        if (!pin || seen.has(pin.id)) continue;
        seen.add(pin.id);
        results.push(pin);
    }

    const rawBookmark = body?.bookmark || null;
    const nextBookmarks = rawBookmark ? [rawBookmark] : [];
    return {
        query: q,
        scope,
        count: results.length,
        bookmarks: nextBookmarks,
        hasMore: nextBookmarks.length > 0,
        results
    };
}

async function getPin(urlOrId) {
    const id = await extractPinId(urlOrId);
    const sourceUrl = `/pin/${id}/`;
    const body = await resource('PinResource', {
        id,
        field_set_key: 'detailed'
    }, sourceUrl, 'www/pin/[id].js');
    const pin = mapPin(body?.data);
    if (!pin) throw Object.assign(new Error(`Pin ${id} tidak ditemukan`), { code: 'NOT_FOUND', pinId: id });
    return pin;
}

async function resolvePin(urlOrId) {
    try {
        return await getPin(urlOrId);
    } catch (err) {
        if (err.code === 'NOT_FOUND' || err.status === 404) return null;
        throw err;
    }
}

async function findBySearch(pinId, rawInput) {
    const slug = String(rawInput).match(/\/pin\/([^/?]+)/)?.[1] || '';
    const words = slug.replace(/[^a-zA-Z0-9\s-]/g, ' ').replace(/-/g, ' ').trim();
    const readable = isOpaqueId(slug) || isNumericId(slug) ? '' : words;
    const query = readable.length > 2 ? readable.slice(0, 60) : 'aesthetic';
    const first = await search(query, { pageSize: 10 });
    const hit = first.results.find((r) => r.id === pinId);
    if (hit) return hit;
    if (first.hasMore) {
        const next = await search(query, { pageSize: 10, bookmarks: first.bookmarks });
        return next.results.find((r) => r.id === pinId) || null;
    }
    return null;
}

async function downloadMedia(url, options = {}) {
    if (typeof url !== 'string' || !url) throw new Error('URL unduhan diperlukan');
    const attempts = Number.isFinite(options.retries) ? options.retries : 2;
    let lastError;
    for (let i = 0; i <= attempts; i++) {
        try {
            const res = await axios.get(url, {
                headers: {
                    'User-Agent': DEFAULT_UA,
                    'Referer': BASE_URL,
                    'Accept': 'image/*,video/*,*/*'
                },
                responseType: 'arraybuffer',
                timeout: options.timeout || 60000,
                maxContentLength: 60 * 1024 * 1024,
                maxRedirects: 5,
                validateStatus: () => true
            });
            if (res.status !== 200) throw new Error(`Unduhan gagal: HTTP ${res.status}`);
            const buf = Buffer.from(res.data);
            if (!buf.length) throw new Error('Berkas kosong');
            return buf;
        } catch (err) {
            lastError = err;
            if (i < attempts) await new Promise((r) => setTimeout(r, 600 * (i + 1)));
        }
    }
    throw lastError;
}

const searchCache = new Map();
const CACHE_TTL = 30 * 60 * 1000;

function cacheRemember(chatId, results, meta = {}) {
    searchCache.set(chatId, { results, meta, at: Date.now() });
}

function cacheRecall(chatId) {
    const entry = searchCache.get(chatId);
    return entry && Date.now() - entry.at < CACHE_TTL ? entry.results : null;
}

function cacheMeta(chatId) {
    const entry = searchCache.get(chatId);
    return entry && Date.now() - entry.at < CACHE_TTL ? entry.meta : null;
}

module.exports = {
    BASE_URL,
    DEFAULT_UA,
    search,
    getPin,
    resolvePin,
    findBySearch,
    extractPinId,
    downloadMedia,
    cacheRemember,
    cacheRecall,
    cacheMeta,
    isNumericId,
    isOpaqueId
};
