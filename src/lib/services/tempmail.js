/**
 * TEMP MAIL (mail.tm)
 *
 * Inbox email sementara gratis lewat API publik mail.tm:
 *   GET  /domains            → daftar domain aktif
 *   POST /accounts           → buat inbox (address + password)
 *   POST /token              → ambil Bearer token
 *   GET  /messages           → daftar pesan
 *   GET  /messages/:id       → isi pesan
 *   DEL  /messages/:id       → hapus pesan
 *   DEL  /accounts/:id       → hapus inbox
 *
 * Inbox tidak disimpan di server bot: plugin menyimpan address+password
 * per chat lalu login ulang saat token kedaluwarsa.
 */
const crypto = require('node:crypto');

const BASE_URL = 'https://api.mail.tm';
const TIMEOUT_MS = 20000;

async function api(path, { method = 'GET', token, body } = {}) {
    const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const msg = data?.message || data?.['hydra:description'] || `HTTP ${res.status}`;
        throw new Error(String(msg));
    }
    return data;
}

/** Domain aktif pertama dari mail.tm. */
async function getDomain() {
    const data = await api('/domains');
    const domain = data?.['hydra:member']?.[0]?.domain;
    if (!domain) throw new Error('Tidak ada domain temp mail yang aktif.');
    return domain;
}

/** Login (address + password) → { token, id }. */
async function login({ address, password }) {
    const data = await api('/token', { method: 'POST', body: { address, password } });
    if (!data?.token) throw new Error('Gagal mendapatkan token inbox.');
    return { token: data.token, id: data.id };
}

/** Buat inbox baru: { address, password, token, id, createdAt }. */
async function createInbox() {
    const domain = await getDomain();
    const address = `bot${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}@${domain}`;
    const password = crypto.randomBytes(9).toString('base64url');
    await api('/accounts', { method: 'POST', body: { address, password } });
    const auth = await login({ address, password });
    return { address, password, ...auth, createdAt: Date.now() };
}

/** Daftar pesan di inbox. */
async function listMessages(token) {
    const data = await api('/messages', { token });
    return (data?.['hydra:member'] || []).map((m) => ({
        id: m.id,
        from: m.from?.address || '',
        subject: m.subject || '(tanpa subjek)',
        intro: m.intro || '',
        seen: !!m.seen,
        createdAt: m.createdAt
    }));
}

/** Isi satu pesan (teks polos, html dibersihkan). */
async function readMessage(token, id) {
    const m = await api(`/messages/${id}`, { token });
    const html = Array.isArray(m.html) ? m.html.join('\n') : (m.html || '');
    return {
        id: m.id,
        from: m.from?.address || '',
        subject: m.subject || '(tanpa subjek)',
        text: m.text || '',
        html: String(html).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s{2,}/g, ' ').trim(),
        createdAt: m.createdAt
    };
}

async function deleteMessage(token, id) { await api(`/messages/${id}`, { method: 'DELETE', token }); }
async function deleteInbox(token, accountId) { await api(`/accounts/${accountId}`, { method: 'DELETE', token }); }

module.exports = { BASE_URL, getDomain, login, createInbox, listMessages, readMessage, deleteMessage, deleteInbox };
