/**
 * CAPRIOLE AI CLIENT
 *
 * API Capriole AI kompatibel dengan OpenAI (Chat Completions / Responses) dan
 * Anthropic Messages. Base URL: https://api.caprioletech.com/v1
 * Dokumentasi: https://docs.capriole.ai
 *
 * Autentikasi memakai API key (Bearer), BUKAN login email/OTP:
 *   CAPRIOLE_API_KEY=...            (wajib)
 *   CAPRIOLE_API_URL=...            (opsional, override base URL)
 *   CAPRIOLE_MODEL=openai-latest    (opsional, model default)
 *
 * Key dibuat di https://www.capriole.ai/?view=api . Tanpa key, service tetap
 * bisa dimuat tetapi `chat()` akan melempar error yang jelas.
 */

const BASE_URL = (process.env.CAPRIOLE_API_URL || 'https://api.caprioletech.com/v1').replace(/\/+$/, '');
const API_KEY = process.env.CAPRIOLE_API_KEY || process.env.CAPRIOLE_AI_API_KEY || '';
const DEFAULT_MODEL = process.env.CAPRIOLE_MODEL || 'openai-latest';

/* Alias model resmi (dari docs): selalu menunjuk flagship terbaru. */
const ALIASES = [
    { id: 'openai-latest', name: 'GPT-6.2 Astra', provider: 'OpenAI' },
    { id: 'claude-latest', name: 'Claude Fable 5.2', provider: 'Anthropic' },
    { id: 'google-latest', name: 'Gemini 4 Carbon', provider: 'Google' }
];

/* Katalog statis dari dokumentasi (https://docs.capriole.ai/guides/choose-a-model).
 * Dipakai sebagai fallback saat API key belum diisi; saat key ada, GET /models
 * tetap diutamakan karena bisa memuat model baru. */
const STATIC_MODELS = [
    ...ALIASES,
    { id: 'openai/gpt-6.2-astra', name: 'GPT-6.2 Astra', provider: 'OpenAI' },
    { id: 'openai/gpt-6.2-sol', name: 'GPT-6.2 Sol', provider: 'OpenAI' },
    { id: 'openai/gpt-6-astra', name: 'GPT-6 Astra', provider: 'OpenAI' },
    { id: 'openai/gpt-6.1-sol', name: 'GPT-6.1 Sol', provider: 'OpenAI' },
    { id: 'openai/gpt-6-sol', name: 'GPT-6 Sol', provider: 'OpenAI' },
    { id: 'openai/gpt-6-luna', name: 'GPT-6 Luna', provider: 'OpenAI' },
    { id: 'anthropic/claude-fable-5-2', name: 'Claude Fable 5.2', provider: 'Anthropic' },
    { id: 'anthropic/claude-opus-5-5', name: 'Claude Opus 5.5', provider: 'Anthropic' },
    { id: 'anthropic/claude-fable-5-1', name: 'Claude Fable 5.1', provider: 'Anthropic' },
    { id: 'google/gemini-4-carbon', name: 'Gemini 4 Carbon', provider: 'Google' },
    { id: 'google/gemini-4-argon', name: 'Gemini 4 Argon', provider: 'Google' },
    { id: 'google/gemini-4-neon', name: 'Gemini 4 Neon', provider: 'Google' },
    { id: 'google/gemini-3.8-flash', name: 'Gemini 3.8 Flash', provider: 'Google' },
    { id: 'xai/grok-4.7', name: 'Grok 4.7', provider: 'xAI' },
    { id: 'zai/glm-5.4', name: 'GLM 5.4', provider: 'Z.ai' },
    { id: 'zai/glm-5.3-flash', name: 'GLM 5.3 Flash', provider: 'Z.ai' },
    { id: 'moonshot/kimi-k3.1-pro', name: 'Kimi K3.1 Pro', provider: 'Moonshot AI' },
    { id: 'qwen/qwen4-max', name: 'Qwen4-Max', provider: 'Alibaba' }
];

const isConfigured = () => Boolean(API_KEY);

function authHeaders() {
    if (!API_KEY) {
        throw new Error('CAPRIOLE_API_KEY belum diisi. Buat key di https://www.capriole.ai/?view=api lalu set di .env.');
    }
    return {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${API_KEY}`
    };
}

/* ───────────── katalog model ─────────────
 * Diambil dari GET /models saat key tersedia (bentuk OpenAI: { data: [{ id }] }),
 * dengan alias resmi sebagai fallback. Di-cache sebentar agar tidak request terus.
 */
let modelCache = { at: 0, list: STATIC_MODELS.map((m) => ({ ...m })) };
const MODEL_TTL_MS = 5 * 60 * 1000;

function normalizeModels(data) {
    const raw = Array.isArray(data) ? data : (Array.isArray(data?.data) ? data.data : []);
    return raw
        .map((x) => {
            if (typeof x === 'string') return { id: x, name: x, provider: '' };
            const id = x?.id || x?.name || x?.model;
            if (!id) return null;
            return { id, name: x?.name || id, provider: x?.owned_by || x?.provider || '' };
        })
        .filter(Boolean);
}

async function listModels({ refresh = false } = {}) {
    if (!isConfigured()) return STATIC_MODELS.map((m) => ({ ...m }));
    if (!refresh && Date.now() - modelCache.at < MODEL_TTL_MS && modelCache.list.length) return modelCache.list.map((m) => ({ ...m }));
    try {
        const res = await fetch(`${BASE_URL}/models`, {
            headers: authHeaders(),
            signal: AbortSignal.timeout(15000)
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const list = normalizeModels(await res.json());
        if (list.length) modelCache = { at: Date.now(), list };
    } catch { /* pakai cache/alias */ }
    return modelCache.list.map((m) => ({ ...m }));
}

/** Cocokkan id/nama model (case-insensitive): id persis → nama persis → mengandung. */
function findModel(query, models = modelCache.list) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return null;
    return models.find((m) => m.id.toLowerCase() === q)
        || models.find((m) => String(m.name).toLowerCase() === q)
        || models.find((m) => m.id.toLowerCase().includes(q) || String(m.name).toLowerCase().includes(q))
        || null;
}

/* ───────────── sesi chat per-chat (in-memory, TTL) ─────────────
 * API-nya stateless; riwayat disimpan di sini supaya follow-up tetap nyambung.
 * Hilang saat bot restart / TTL lewat.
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

/** Baca respons SSE gaya OpenAI (`data: {...}`) sampai `[DONE]`. */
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
 * Kirim satu request chat (stateless).
 * @returns {Promise<string>} teks jawaban
 */
async function request({ messages, model = DEFAULT_MODEL, temperature, maxTokens, stream = true, timeoutMs = 120000 }) {
    if (!Array.isArray(messages) || !messages.length) throw new Error('messages kosong');
    const body = { model, messages, stream };
    if (typeof temperature === 'number') body.temperature = temperature;
    if (typeof maxTokens === 'number') body.max_tokens = maxTokens;

    const res = await fetch(`${BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs)
    });

    if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
            const j = await res.json();
            msg = j?.error?.message || j?.error || j?.message || msg;
        } catch { /* body bukan JSON */ }
        throw new Error(String(msg));
    }

    const type = res.headers.get('content-type') || '';
    if (type.includes('application/json')) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content || data?.output_text || '';
        if (!text) throw new Error('Respons kosong dari server.');
        return text;
    }
    const text = await readStream(res);
    if (!text) throw new Error('Respons kosong dari server.');
    return text;
}

/* Helper konten multimodal (format OpenAI Chat Completions). */
const textPart = (text) => ({ type: 'text', text: String(text) });
const imagePart = (buffer, mimetype = 'image/jpeg') => ({
    type: 'image_url',
    image_url: { url: `data:${mimetype};base64,${Buffer.from(buffer).toString('base64')}` }
});
const filePart = (buffer, filename, mimetype = 'application/pdf') => ({
    type: 'file',
    file: { filename: String(filename || 'file.pdf'), file_data: `data:${mimetype};base64,${Buffer.from(buffer).toString('base64')}` }
});

/**
 * Chat dengan konteks per chat. Riwayat disimpan otomatis.
 * `prompt` (teks) atau `content` (array part multimodal) untuk satu pesan.
 * Lampiran tidak disimpan di riwayat (hemat token); hanya teksnya.
 * @returns {Promise<{ text: string, model: string }>}
 */
async function chat({ chatId, prompt, content, model, system, timeoutMs }) {
    const s = getSession(chatId);
    const useModel = model ? (findModel(model)?.id || model) : s.model;
    const userContent = Array.isArray(content) && content.length ? content : String(prompt ?? '');
    const messages = [
        ...(system ? [{ role: 'system', content: String(system) }] : []),
        ...s.messages,
        { role: 'user', content: userContent }
    ];
    const text = await request({ messages, model: useModel, timeoutMs });

    const historyText = Array.isArray(userContent)
        ? (userContent.filter((p) => p.type === 'text').map((p) => p.text).join('\n').trim() || '[lampiran]')
        : userContent;
    s.messages = [...s.messages, { role: 'user', content: historyText }, { role: 'assistant', content: text }];
    s.model = useModel;
    s.updatedAt = Date.now();
    return { text, model: useModel };
}

module.exports = {
    BASE_URL, DEFAULT_MODEL, ALIASES,
    isConfigured,
    listModels, findModel,
    getSession, resetSession, setSessionModel,
    textPart, imagePart, filePart,
    request, chat
};
