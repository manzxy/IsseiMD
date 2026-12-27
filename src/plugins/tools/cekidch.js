/**
 * Plugin: Cek ID Channel
 * Mengambil ID + metadata WhatsApp Channel dari banyak sumber:
 *   1. Link channel  : https://whatsapp.com/channel/<kode>  (boleh dengan /<postId>)
 *   2. Kode invite   : kode alfanumerik channel saja
 *   3. JID channel   : 120363...@newsletter
 *   4. Reply forward : pesan yang diteruskan dari channel
 * Metadata diambil dari server WhatsApp via sock.newsletterMetadata().
 */
const WRAPPERS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'ephemeralMessage', 'documentWithCaptionMessage', 'botInvokeMessage'];

/** Buka bungkus pesan (view once, ephemeral, dst) sampai isi aslinya. */
function unwrap(message) {
    let msg = message;
    for (let i = 0; msg && i < 6; i++) {
        const wrap = WRAPPERS.find((w) => msg[w]?.message);
        if (!wrap) break;
        msg = msg[wrap].message;
    }
    return msg || {};
}

const LINK_RE = /(?:https?:\/\/)?(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9_-]+)(?:\/(\d+))?/i;
const CODE_RE = /^[A-Za-z0-9_-]{16,}$/;
const JID_RE = /^(\d{10,})@newsletter$/i;

/** Ambil info channel dari pesan yang di-reply (forward dari channel). */
function infoDariReply(quoted) {
    const msg = unwrap(quoted?.message);
    const type = Object.keys(msg).find((k) => k !== 'messageContextInfo');
    const info = type ? msg[type]?.contextInfo?.forwardedNewsletterMessageInfo : null;
    if (!info || typeof info !== 'object') return null;
    return {
        jid: info.newsletterJid || null,
        name: info.newsletterName || null,
        serverMessageId: info.serverMessageId ?? null
    };
}

/** Tentukan target dari teks / reply. */
function bacaTarget(text, quoted) {
    const raw = String(text || '').trim();
    const link = raw.match(LINK_RE);
    if (link) return { mode: 'invite', value: link[1], postId: link[2] || null, label: 'Link Channel' };
    const jid = raw.match(JID_RE);
    if (jid) return { mode: 'jid', value: `${jid[1]}@newsletter`, postId: null, label: 'JID Channel' };
    if (CODE_RE.test(raw)) return { mode: 'invite', value: raw, postId: null, label: 'Kode Invite' };
    const forward = infoDariReply(quoted);
    if (forward?.jid) return { mode: 'jid', value: forward.jid, postId: forward.serverMessageId, name: forward.name, label: 'Forward Channel' };
    return null;
}

function waktu(ms) {
    const n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return null;
    const d = new Date(n > 1e12 ? n : n * 1000);
    try {
        return d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }) + ' WIB';
    } catch { return d.toISOString(); }
}

function bantuan(prefix, command) {
    return (
        `*📂 CEK ID CHANNEL*\n\n` +
        `Kirim salah satu:\n` +
        `*1. Link channel:*\n\`${prefix}${command} https://whatsapp.com/channel/xxxx\`\n` +
        `_(link post juga bisa: .../channel/xxxx/123)_\n\n` +
        `*2. Kode invite:*\n\`${prefix}${command} xxxxxxxxxxxxxxxxxxxxx\`\n\n` +
        `*3. JID channel:*\n\`${prefix}${command} 120363xxxxxxxx@newsletter\`\n\n` +
        `*4. Reply pesan forward dari channel:*\n\`${prefix}${command}\``
    );
}

function hasil(meta, target) {
    const id = meta.id || meta.jid || target.value;
    const nama = meta.name || target.name || '-';
    const verified = String(meta.verification || '').toUpperCase() === 'VERIFIED' ? ' ☑️' : '';
    const subs = Number(meta.subscribers ?? meta.subscribersCount ?? 0);
    const lines = [
        `📢 *CHANNEL INFO*`,
        `──────────────────────`, ``,
        `📛 *Nama:* ${nama}${verified}`,
        `🆔 *ID Channel:*`, `\`${id}\`\n`
    ];
    if (subs) lines.push(`👥 *Pengikut:* ${subs.toLocaleString('id-ID')}`);
    if (meta.state) lines.push(`🟢 *Status:* ${meta.state}`);
    if (meta.viewerRole) lines.push(`🙋 *Peran Bot:* ${meta.viewerRole}`);
    if (meta.mutedFollower || meta.mutedAdmin) lines.push(`🔕 *Notifikasi:* mute`);
    if (meta.handle) lines.push(`🏷️ *Handle:* @${String(meta.handle).replace(/^@/, '')}`);
    const invite = meta.invite || (target.mode === 'invite' ? target.value : null);
    if (invite) lines.push(`🔗 *Invite:* \`https://whatsapp.com/channel/${invite}\``);
    const dibuat = waktu(meta.creationTime);
    if (dibuat) lines.push(`📅 *Dibuat:* ${dibuat}`);
    if (target.postId) lines.push(`📌 *Post ID:* ${target.postId}`);
    const desc = String(meta.description || '').trim();
    if (desc) {
        const potong = desc.length > 300 ? `${desc.slice(0, 300)}…` : desc;
        lines.push(``, `📝 *Deskripsi:*`, potong);
    }
    lines.push(``, `──────────────────────`, `_Sumber: ${target.label}_`);
    return lines.join('\n');
}

module.exports = {
    name: 'Cek ID Channel',
    command: ['cekidch', 'idch', 'channelid'],
    category: 'tools',
    description: 'Cek ID & metadata WhatsApp Channel dari link, kode, JID, atau pesan forward',
    usage: '.cekidch <link|kode|jid>  •  reply pesan forward channel',
    limit: 0,

    async execute(sock, m, { text, reply, quoted, prefix, command, from }) {
        const target = bacaTarget(text, quoted || m.quoted);
        if (!target) return reply(bantuan(prefix, command));

        await reply('⏳ Mengambil metadata channel...');

        try {
            const meta = await sock.newsletterMetadata(target.mode, target.value);
            if (!meta || !(meta.id || meta.jid)) {
                return reply(`❌ Channel tidak ditemukan.\nPastikan link/kode valid dan channel bersifat publik.`);
            }
            const caption = hasil(meta, target);
            const foto = meta.preview?.url || meta.picture?.url;
            const jid = from || m.chat || m.key?.remoteJid;
            if (foto && jid) {
                try {
                    await sock.sendMessage(jid, { image: { url: foto }, caption }, { quoted: m });
                    return;
                } catch { /* fallback teks */ }
            }
            return reply(caption);
        } catch (err) {
            const msg = String(err?.message || '').slice(0, 200);
            return reply(
                `❌ *Gagal mengambil metadata channel.*\n${msg ? `${msg}\n` : ''}` +
                `_Pastikan link/kode valid, channel publik, dan bot tidak diblokir._`
            );
        }
    }
};
