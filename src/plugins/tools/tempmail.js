/**
 * Plugin: Temp Mail
 * Buat inbox email sementara, cek pesan masuk, baca isi, dan hapus.
 * Inbox disimpan per chat di memori (hilang saat bot restart).
 */
const tempmail = require('../../lib/services/tempmail');

const inboxes = new Map();   // chatId -> { address, password, token, id, lastList: [] }

async function ensureToken(box) {
    if (!box.token) Object.assign(box, await tempmail.login({ address: box.address, password: box.password }));
    return box.token;
}

module.exports = {
    name: 'Temp Mail',
    command: ['tempmail', 'inbox', 'cekmail', 'readmail', 'delmail'],
    category: 'tools',
    description: 'Email sementara: buat inbox, cek pesan, baca, hapus',
    usage: '.tempmail (buat inbox)\n.inbox (cek pesan)\n.readmail <nomor|id>\n.delmail (hapus inbox)',
    limit: 0,

    async execute(sock, m, { command, text, reply, prefix, from }) {
        let box = inboxes.get(from);

        if (command === 'tempmail') {
            if (box) {
                return reply(
                    `📧 *TEMP MAIL AKTIF*\n\n` +
                    `Alamat: \`${box.address}\`\n` +
                    `Password: \`${box.password}\`\n\n` +
                    `Cek pesan: \`${prefix}inbox\`\n` +
                    `Hapus: \`${prefix}delmail\``
                );
            }
            try {
                box = { ...(await tempmail.createInbox()), lastList: [] };
                inboxes.set(from, box);
                return reply(
                    `📧 *TEMP MAIL DIBUAT*\n\n` +
                    `Alamat: \`${box.address}\`\n` +
                    `Password: \`${box.password}\`\n\n` +
                    `Pakai alamat ini untuk terima email verifikasi, lalu:\n` +
                    `• \`${prefix}inbox\` cek pesan\n` +
                    `• \`${prefix}readmail <nomor>\` baca pesan\n` +
                    `• \`${prefix}delmail\` hapus inbox`
                );
            } catch (err) {
                return reply(`❌ Gagal membuat inbox: ${err.message}`);
            }
        }

        if (!box) return reply(`❌ Belum punya inbox. Ketik *${prefix}tempmail* dulu.`);

        if (command === 'delmail') {
            try { await tempmail.deleteInbox(await ensureToken(box), box.id); } catch { /* inbox mungkin sudah hilang */ }
            inboxes.delete(from);
            return reply('🗑️ Inbox temp mail dihapus.');
        }

        if (command === 'readmail') {
            const q = String(text || '').trim();
            if (!q) return reply(`Format: \`${prefix}readmail <nomor|id>\` (nomor dari hasil ${prefix}inbox)`);
            const target = /^\d+$/.test(q) ? box.lastList[Number(q) - 1] : box.lastList.find((x) => x.id === q) || { id: q };
            if (!target?.id) return reply('❌ Pesan tidak ditemukan. Cek daftar dengan ' + prefix + 'inbox dulu.');
            try {
                const msg = await tempmail.readMessage(await ensureToken(box), target.id);
                const body = (msg.text || msg.html || '(kosong)').slice(0, 12000);
                return reply(
                    `📨 *PESAN TEMP MAIL*\n\n` +
                    `Dari: ${msg.from}\n` +
                    `Subjek: ${msg.subject}\n` +
                    `Waktu: ${msg.createdAt || '-'}\n\n` +
                    `${body}`
                );
            } catch (err) {
                return reply(`❌ Gagal membaca pesan: ${err.message}`);
            }
        }

        // inbox / cekmail
        try {
            const list = await tempmail.listMessages(await ensureToken(box));
            box.lastList = list;
            if (!list.length) return reply(`📭 Inbox \`${box.address}\` kosong.\n_Tunggu email masuk, lalu cek lagi._`);
            const lines = list.map((x, i) =>
                `${i + 1}. ${x.seen ? '📖' : '🆕'} *${x.subject}*\n   dari ${x.from}\n   ${x.intro.slice(0, 80)}`
            );
            return reply(
                `📬 *INBOX* \`${box.address}\`\n\n${lines.join('\n\n')}\n\n` +
                `Baca: \`${prefix}readmail <nomor>\``
            );
        } catch (err) {
            return reply(`❌ Gagal cek inbox: ${err.message}`);
        }
    }
};
