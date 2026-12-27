/**
 * RUSHER AI CLIENT
 *
 * Endpoint publik yang dipakai situs rusherai.com (Cloudflare Worker).
 * TIDAK memakai session/API key: tiap request stateless dan harus mengirim
 * ulang seluruh riwayat `messages`. Server hanya memeriksa header Origin.
 * Daftar model diambil dari bundle JS situs (bisa berubah kapan saja).
 *
 * Katalog model + endpoint ada di `rusher-models.json` (hasil skrep situs).
 * Override lewat env bila perlu: RUSHER_API_URL, RUSHER_ORIGIN, RUSHER_MODEL.
 */
const CATALOG = require('./rusher-models.json');

const BASE_URL = (process.env.RUSHER_API_URL || CATALOG.endpoint).replace(/\/+$/, '');
const ORIGIN = process.env.RUSHER_ORIGIN || CATALOG.origin;
const MODELS = CATALOG.models;
const DEFAULT_MODEL = process.env.RUSHER_MODEL || CATALOG.defaultModel;

const listModels = () => MODELS.map((m) => ({ ...m }));

/** Cocokkan id/nama model (case-insensitive): id persis → nama persis → mengandung. */
function findModel(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return null;
    const byId = MODELS.find((m) => m.id.toLowerCase() === q);
    if (byId) return byId;
    const byName = MODELS.find((m) => m.name.toLowerCase() === q);
    if (byName) return byName;
    return MODELS.find((m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)) || null;
}

/* ───────────── sesi chat per-chat (in-memory, TTL) ─────────────
 * API-nya stateless; riwayat disimpan di sini agar follow-up ("lanjut",
 * "jelaskan lagi") tetap nyambung. Hilang saat bot restart / TTL lewat.
 */
const SESSION_TTL_MS = 30 * 60 * 1000;
const sessions = new Map();

function getSession(chatId) {
    const key = String(chatId || '');
    let s = sessions.get(key);
    if (!s || Date.now() - s.updatedAt > SESSION_TTL_MS) {
        s = { model: DEFAULT_MODEL, messages: [], updatedAt: Date.now() };
        sessions.set(key, s);
    }
    return s;
}
function resetSession(chatId) { sessions.delete(String(chatId || '')); }
function setSessionModel(chatId, modelId) {
    const s = getSession(chatId);
    s.model = modelId;
    s.updatedAt = Date.now();
}

/** Baca respons SSE (data: {...}) gaya OpenAI sampai [DONE]. */
async function readStream(res) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buf = '';
    let out = '';
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) {
            const t = line.trim();
            if (!t || t === 'data: [DONE]' || !t.startsWith('data:')) continue;
            try {
                const j = JSON.parse(t.slice(5).trim());
                const delta = j?.choices?.[0]?.delta?.content || j?.choices?.[0]?.message?.content || '';
                if (delta) out += delta;
            } catch { /* abaikan baris rusak */ }
        }
    }
    return out;
}

/**
 * Kirim satu request chat ke server.
 * @returns {Promise<string>} teks jawaban
 */
async function request({ messages, model = DEFAULT_MODEL, thinking = false, deepSearch = false, timeoutMs = 120000 }) {
    if (!Array.isArray(messages) || !messages.length) throw new Error('messages kosong');
    const res = await fetch(`${BASE_URL}/api/chat`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Origin: ORIGIN,
            Referer: `${ORIGIN}/`
        },
        body: JSON.stringify({
            messages,
            modelId: model,
            thinking: !!thinking,
            deepSearch: !!deepSearch,
            stream: false
        }),
        signal: AbortSignal.timeout(timeoutMs)
    });

    if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
            const j = await res.json();
            if (j?.error) msg = String(j.error);
        } catch { /* body bukan JSON */ }
        throw new Error(msg);
    }

    const type = res.headers.get('content-type') || '';
    if (type.includes('application/json')) {
        const data = await res.json();
        const text = data?.content || data?.choices?.[0]?.message?.content || '';
        if (!text) throw new Error('Respons kosong dari server.');
        return text;
    }
    const text = await readStream(res);
    if (!text) throw new Error('Respons kosong dari server.');
    return text;
}

/**
 * Chat dengan konteks per chat. Riwayat disimpan otomatis.
 * @returns {Promise<{ text: string, model: string }>}
 */
async function chat({ chatId, prompt, model, thinking = false, deepSearch = false, timeoutMs }) {
    const s = getSession(chatId);
    const useModel = model ? (findModel(model)?.id || s.model) : s.model;
    // Riwayat tidak dipotong: seluruh konteks dikirim ulang (batas sebenarnya
    // hanya context window model di server, yang akan menjawab error bila lewat).
    const messages = [...s.messages, { role: 'user', content: String(prompt) }];
    const text = await request({ messages, model: useModel, thinking, deepSearch, timeoutMs });
    s.messages = [...messages, { role: 'assistant', content: text }];
    s.model = useModel;
    s.updatedAt = Date.now();
    return { text, model: useModel };
}

module.exports = {
    BASE_URL, ORIGIN, MODELS, DEFAULT_MODEL,
    listModels, findModel,
    getSession, resetSession, setSessionModel,
    request, chat
};
