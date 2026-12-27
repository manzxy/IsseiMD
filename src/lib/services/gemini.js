const API_BASE = (process.env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
const FALLBACK_MODELS = [
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash'
];

function apiKey() {
    return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENAI_API_KEY || '';
}

function isConfigured() {
    return Boolean(apiKey());
}

function modelList() {
    const preferred = process.env.GEMINI_MODEL || '';
    return [...new Set([preferred, ...FALLBACK_MODELS].filter(Boolean))];
}

function defaultModel() {
    return modelList()[0];
}

async function requestModel(model, { system, contents, temperature, maxOutputTokens, timeoutMs }) {
    const key = apiKey();
    if (!key) throw new Error('GEMINI_API_KEY belum diisi');
    const url = `${API_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    const body = {
        contents,
        generationConfig: {
            temperature,
            topP: 0.95,
            maxOutputTokens
        }
    };
    if (system) body.system_instruction = { parts: [{ text: String(system) }] };

    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) {
        let detail = '';
        try {
            const data = await res.json();
            detail = data?.error?.message || '';
        } catch {
        }
        const err = new Error(`HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
        err.status = res.status;
        throw err;
    }
    const data = await res.json();
    const candidate = data?.candidates?.[0];
    const answer = (candidate?.content?.parts || [])
        .map((part) => part?.text || '')
        .join('')
        .trim();
    if (!answer) {
        const reason = candidate?.finishReason || data?.promptFeedback?.blockReason || 'respons kosong';
        throw new Error(`Respons kosong (${reason})`);
    }
    return answer;
}

async function generate({ system = '', history = [], prompt = '', temperature = 0.9, maxOutputTokens = 220, timeoutMs = 20000 }) {
    if (!isConfigured()) throw new Error('GEMINI_API_KEY belum diisi');
    const cleanHistory = (Array.isArray(history) ? history : [])
        .filter((item) => item && item.content)
        .map((item) => ({
            role: item.role === 'assistant' || item.role === 'model' ? 'model' : 'user',
            parts: [{ text: String(item.content) }]
        }));
    const contents = [
        ...cleanHistory,
        { role: 'user', parts: [{ text: String(prompt ?? '') }] }
    ];

    let lastError;
    for (const model of modelList()) {
        try {
            return await requestModel(model, {
                system,
                contents,
                temperature,
                maxOutputTokens,
                timeoutMs: Math.max(3000, Number(timeoutMs) || 20000)
            });
        } catch (err) {
            lastError = err;
            if (err.status !== 404) break;
        }
    }
    throw lastError || new Error('Gagal menghubungi Gemini');
}

module.exports = {
    API_BASE,
    isConfigured,
    modelList,
    defaultModel,
    generate
};
