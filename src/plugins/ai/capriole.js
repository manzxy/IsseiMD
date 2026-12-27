/**
 * Plugin: AI Chat (Capriole AI)
 * Multi-model lewat API Capriole (OpenAI-compatible). Butuh API key di .env:
 *   CAPRIOLE_API_KEY=...
 * Key dibuat di https://www.capriole.ai/?view=api .
 * Konteks percakapan disimpan per chat di memori (lib/services/capriole.js).
 *
 * Bisa menerima lampiran: kirim/reply gambar atau dokumen dengan caption .cap.
 *   - Gambar (jpg/png)  → dikirim sebagai input multimodal
 *   - PDF              → dikirim sebagai file input
 *   - Teks/CSV/JSON/MD → dibaca lalu ditempel sebagai teks
 * Output tetap teks; bila jawaban memuat URL gambar, bot ikut mengirim gambarnya.
 * (Pembuatan gambar lewat API Capriole belum tersedia di dokumentasi publik.)
 */
const {
    chat, findModel, listModels, getSession, setSessionModel, resetSession,
    isConfigured, DEFAULT_MODEL, textPart, imagePart, filePart
} = require('../../lib/services/capriole');
const { downloadContentFromMessage } = require('../../lib/wa/mediaDownload');

// Satu pesan WhatsApp dibatasi ~65k karakter, jadi teks dipecah per potongan.
const CHUNK = 30000;
const MAX_IMAGE = 10 * 1024 * 1024;   // 10 MB (batas gambar/PDF Capriole)
const MAX_TEXT = 4 * 1024 * 1024;     // 4 MB (batas dokumen teks)

/** Kirim teks panjang utuh (dipecah hanya karena batas pesan WhatsApp). */
async function sendLong(reply, raw) {
    const text = String(raw || '').trim();
    if (!text) return reply('(jawaban kosong)');
    for (let i = 0; i < text.length; i += CHUNK) await reply(text.slice(i, i + CHUNK));
}

function notConfigured(prefix) {
    return `🔑 *CAPRIOLE belum diset*\n\n` +
        `Isi \`CAPRIOLE_API_KEY\` di file .env, lalu restart bot.\n` +
        `Buat key di: https://www.capriole.ai/?view=api\n\n` +
        `Setelah itu coba \`${prefix}cap halo\`.`;
}

const fmtKB = (n) => `${(Number(n) / 1024).toFixed(1)} KB`;

async function streamToBuffer(stream) {
    const chunks = [];
    for await (const c of stream) chunks.push(Buffer.from(c));
    return Buffer.concat(chunks);
}

const isTextMime = (t) => /^text\/|json|xml|csv|markdown|javascript|yaml|x-www-form-urlencoded/i.test(String(t || ''));

/**
 * Ubah lampiran (gambar/dokumen) dari pesan atau pesan yang di-reply menjadi
 * satu content part. Mengembalikan null bila tidak ada lampiran.
 */
async function attachmentPart(quoted, m, mtype, reply) {
    const src = quoted || m;
    const msg = src?.message || m?.message;
    const type = quoted ? quoted.mtype : mtype;
    if (!msg || !type) return null;

    if (type === 'imageMessage') {
        const node = msg.imageMessage;
        if (!node) return null;
        const buffer = await streamToBuffer(await downloadContentFromMessage(node, 'image'));
        if (buffer.length > MAX_IMAGE) throw new Error(`Gambar terlalu besar (${fmtKB(buffer.length)} > 10 MB).`);
        return imagePart(buffer, node.mimetype || 'image/jpeg');
    }

    if (type === 'documentMessage') {
        const node = msg.documentMessage;
        if (!node) return null;
        const mime = node.mimetype || 'application/octet-stream';
        const filename = node.fileName || 'file';
        const buffer = await streamToBuffer(await downloadContentFromMessage(node, 'document'));

        if (mime.startsWith('image/')) {
            if (buffer.length > MAX_IMAGE) throw new Error(`Gambar terlalu besar (${fmtKB(buffer.length)} > 10 MB).`);
            return imagePart(buffer, mime);
        }
        if (mime === 'application/pdf') {
            if (buffer.length > MAX_IMAGE) throw new Error(`PDF terlalu besar (${fmtKB(buffer.length)} > 10 MB).`);
            return filePart(buffer, filename, mime);
        }
        if (isTextMime(mime)) {
            if (buffer.length > MAX_TEXT) throw new Error(`Dokumen terlalu besar (${fmtKB(buffer.length)} > 4 MB).`);
            return textPart(`\n\n--- Isi file: ${filename} ---\n${buffer.toString('utf8')}`);
        }
        await reply(`⚠️ Jenis file *${mime}* belum didukung.\nKirim sebagai gambar (jpg/png), PDF, atau file teks (txt/csv/json/md).`);
        return null;
    }

    return null;
}

/** Ambil URL gambar dari jawaban model (markdown image atau URL berakhiran ekstensi gambar). */
function extractImageUrls(text) {
    const out = new Set();
    const md = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/gi;
    let m;
    while ((m = md.exec(text))) out.add(m[1]);
    const bare = /https?:\/\/[^\s<>"')\]]+?\.(?:png|jpe?g|webp|gif)(?:\?[^\s<>"')\]]*)?/gi;
    while ((m = bare.exec(text))) out.add(m[0]);
    return [...out].slice(0, 4);
}

module.exports = {
    name: 'AI Chat (Capriole)',
    command: ['cap', 'capmodel', 'capreset'],
    category: 'ai',
    description: 'Chat AI multi-model Capriole (GPT, Claude, Gemini, Grok, GLM, Kimi, Qwen) + kirim gambar/file',
    usage: '.cap <pertanyaan>\n.cap @<model> <pertanyaan>\n.cap (reply gambar/dokumen)\n.capmodel [id]\n.capreset',
    limit: 1,

    async execute(sock, m, { command, text, reply, prefix, from, quoted, mtype }) {
        if (command === 'capreset') {
            resetSession(from);
            return reply('🧹 Konteks chat Capriole di chat ini di-reset.');
        }

        if (command === 'capmodel') {
            const q = String(text || '').trim();
            const models = await listModels();
            if (q) {
                const found = findModel(q, models);
                if (!found) return reply(`❌ Model *${q}* tidak dikenal.\nKetik \`${prefix}capmodel\` untuk daftar.`);
                setSessionModel(from, found.id);
                return reply(`✅ Model chat aktif: *${found.name}* (\`${found.id}\`)`);
            }
            const active = getSession(from).model;
            const lines = models.map((x) => `${x.id === active ? '✅' : '•'} *${x.name}* (\`${x.id}\`)${x.provider ? ` — ${x.provider}` : ''}`);
            return reply(
                `🤖 *MODEL CAPRIOLE*\n\n${lines.join('\n')}\n\n` +
                `Pilih: \`${prefix}capmodel <id>\`\n` +
                `Default: \`${DEFAULT_MODEL}\``
            );
        }

        // cap
        if (!isConfigured()) return reply(notConfigured(prefix));

        let prompt = String(text || '').trim();
        let model = null;
        const tag = prompt.match(/^@(\S+)\s+/);
        if (tag) {
            const found = findModel(tag[1]);
            if (found) { model = found.id; prompt = prompt.slice(tag[0].length).trim(); }
        }

        const hasAttachment = ['imageMessage', 'documentMessage'].includes(quoted?.mtype || mtype);
        if (!prompt && !hasAttachment) {
            const active = getSession(from).model;
            return reply(
                `🤖 *CAPRIOLE AI CHAT*\n\n` +
                `• \`${prefix}cap <pertanyaan>\`\n` +
                `• \`${prefix}cap @claude <pertanyaan>\` (pilih model sekali pakai)\n` +
                `• Reply/kirim *gambar* atau *dokumen* dengan caption \`${prefix}cap <pertanyaan>\`\n` +
                `• \`${prefix}capmodel [id]\` daftar / pilih model\n` +
                `• \`${prefix}capreset\` reset konteks\n\n` +
                `Model aktif di chat ini: *${active}*`
            );
        }

        try {
            const parts = [];
            if (prompt) parts.push(textPart(prompt));
            const att = await attachmentPart(quoted, m, mtype, reply);
            if (att) parts.push(att);
            if (!parts.length) return reply('❌ Tidak ada teks atau lampiran yang bisa dikirim.');
            if (!prompt && att) parts.unshift(textPart(att.type === 'image_url' ? 'Jelaskan gambar ini.' : 'Ringkas dokumen ini.'));

            const { text: answer } = await chat({
                chatId: from,
                content: parts.length > 1 || att ? parts : undefined,
                prompt,
                model
            });
            await sendLong(reply, answer);

            // Bila jawaban memuat URL gambar, kirim gambarnya juga.
            const images = extractImageUrls(answer);
            for (const url of images) {
                try {
                    await sock.sendMessage(from, { image: { url }, caption: '🖼️ dari jawaban AI' }, { quoted: m });
                } catch { /* biarkan teksnya saja */ }
            }
        } catch (err) {
            const msg = /timeout|abort/i.test(String(err?.name || err?.message || ''))
                ? 'Server tidak merespons dalam batas waktu. Coba lagi.'
                : (err?.message || 'Gagal menghubungi server AI.');
            return reply(`❌ *AI gagal menjawab*\n\n${msg}`);
        }
    }
};
