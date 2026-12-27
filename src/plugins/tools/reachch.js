const POST_URL = /^https?:\/\/(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9_-]+)\/(\d+)(?:[/?#]|$)/i;

const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('id', { granularity: 'grapheme' })
    : null;

function satuEmoji(value) {
    const teks = String(value || '').trim();
    if (!teks) return null;
    const bagian = segmenter
        ? Array.from(segmenter.segment(teks), part => part.segment)
        : Array.from(teks);
    return bagian.length === 1 ? bagian[0] : null;
}

function idServer(value) {
    if (value == null) return null;
    const mentah = typeof value === 'object' && typeof value.toString === 'function'
        ? value.toString()
        : value;
    const angka = Number(mentah);
    return Number.isSafeInteger(angka) && angka > 0 ? angka : null;
}

function infoDariReply(quoted) {
    const pesan = quoted?.message;
    if (!pesan) return null;
    const tipe = Object.keys(pesan).find(key => key !== 'messageContextInfo');
    const info = pesan?.[tipe]?.contextInfo?.forwardedNewsletterMessageInfo;
    return info && typeof info === 'object' ? info : null;
}

function bacaTarget(args, quoted) {
    const link = String(args[0] || '').match(POST_URL);
    const forward = link ? null : infoDariReply(quoted);

    return {
        invite: link ? link[1] : null,
        newsletterJid: forward?.newsletterJid || null,
        serverId: idServer(link ? link[2] : forward?.serverMessageId),
        emoji: satuEmoji(args.slice(link ? 1 : 0).join(' '))
    };
}

function butuhIkut(err) {
    return /follow|subscribe|participant|forbidden|belum mengikuti|tidak mengikuti/i.test(String(err?.message || ''));
}

function ringkasError(err) {
    let detail = String(err?.message || '').trim();
    if (!detail && err?.output?.payload != null) {
        detail = typeof err.output.payload === 'string'
            ? err.output.payload
            : JSON.stringify(err.output.payload);
    }
    if (!detail) return 'Terjadi kesalahan yang tidak diketahui.';
    return detail.length > 250 ? `${detail.slice(0, 250)}…` : detail;
}

function bantuan(prefix, command) {
    return (
        `*💬 REACTION CHANNEL*\n\n` +
        `Beri reaksi emoji ke sebuah post Channel WhatsApp.\n\n` +
        `*Cara 1 — pakai link post:*\n` +
        `\`${prefix}${command} <link_post> <emoji>\`\n` +
        `Contoh: \`${prefix}${command} https://whatsapp.com/channel/xxxx/123 🔥\`\n\n` +
        `*Cara 2 — reply post dari Channel:*\n` +
        `\`${prefix}${command} 🔥\`\n\n` +
        `_Cukup satu emoji. Link harus menyertakan angka ID post di akhir._`
    );
}

function hasilReaksi({ payload, result, followed }) {
    return (
        `✅ *REAKSI TERKIRIM*\n\n` +
        `📢 Saluran : ${payload.newsletterJid}\n` +
        `🆔 Post    : ${payload.parentMessageServerId}\n` +
        `😀 Emoji   : ${payload.reactionCode}\n` +
        (followed ? `ℹ️ Bot mengikuti saluran ini agar bisa bereaksi.\n` : '') +
        (result?.stanzaId ? `🔖 ID      : ${result.stanzaId}\n` : '')
    );
}

async function kirimReaksi(sock, target) {
    const api = sock.zapo?.newsletter;
    if (!api?.react) {
        throw new Error('Reaksi channel belum tersedia. Silakan restart bot sebentar.');
    }

    const payload = {
        newsletterJid: target.newsletterJid,
        parentMessageServerId: target.serverId,
        reactionCode: target.emoji
    };

    if (target.invite) {
        const meta = await sock.newsletterMetadata('invite', target.invite);
        if (!meta?.id) {
            throw new Error('Saluran tidak ditemukan. Pastikan link channel valid dan bersifat publik.');
        }
        payload.newsletterJid = meta.id;
    }

    try {
        return { payload, result: await api.react(payload), followed: false };
    } catch (err) {
        if (!api.follow || !butuhIkut(err)) throw err;
        await api.follow(payload.newsletterJid);
        return { payload, result: await api.react(payload), followed: true };
    }
}

module.exports = {
    name: 'Reaction Channel',
    command: ['reachch', 'reactionch', 'reach'],
    category: 'tools',
    description: 'Mengirim reaksi emoji ke pesan Channel WhatsApp lewat link atau reply',
    usage: '.reachch <link_post_channel> <emoji> | reply post channel + .reachch <emoji>',

    async execute(sock, m, { args, quoted, reply, prefix, command }) {
        const target = bacaTarget(args, quoted);

        if (!target.serverId || !target.emoji || (!target.invite && !target.newsletterJid)) {
            return reply(bantuan(prefix, command));
        }

        await reply('⏳ Mengirim reaksi...');

        try {
            const hasil = await kirimReaksi(sock, target);
            return await reply(hasilReaksi(hasil));
        } catch (err) {
            return await reply(`❌ *Gagal mengirim reaksi*\n\n${ringkasError(err)}\n\n_Coba periksa link/emoji, lalu ulangi sebentar._`);
        }
    }
};
