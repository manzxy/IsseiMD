const accessGate = require('../../handler/accessGate');
const { button } = require('../../lib/wa/rich');

const EXEMPT_LABEL = {
    owner: 'Owner / Root Owner',
    jadibot: 'Jadibot',
    'rent-group': 'Grup Sewa',
    renter: 'Penyewa Bot'
};

module.exports = {
    name: 'Verifikasi Akses',
    command: ['verify', 'cekjoin', 'cekgate', 'cekakses'],
    category: 'main',
    register: false,
    limit: 0,
    description: 'Cek keanggotaan channel & grup untuk membuka akses bot',
    usage: '.verify',
    async execute(sock, m, ctx) {
        const { from, prefix, reply, config } = ctx;
        const st = await accessGate.status(sock, m, {
            from,
            isGroup: ctx.isGroup,
            body: ctx.body,
            kind: ctx.kind,
            unwrapped: ctx.unwrapped,
            user: ctx.user,
            group: ctx.group,
            identity: { jid: ctx.sender, number: ctx.senderNumber, lid: ctx.senderLid || ctx.identity?.lid || '' },
            senderNumber: ctx.senderNumber,
            isOwner: ctx.isOwner,
            isRootOwner: ctx.isRootOwner,
            config
        });

        let body;
        if (!st.enabled) {
            body = '✅ Access gate sedang nonaktif. Semua fitur bisa dipakai.';
        } else if (st.exempt) {
            body = `✅ Kamu tidak terkena gate akses.\nPengecualian: *${EXEMPT_LABEL[st.exempt] || st.exempt}*\n\nKetik *${prefix}menu* untuk mulai.`;
        } else if (!st.blocked) {
            body =
                `✅ *VERIFIKASI BERHASIL*\n` +
                `━━━━━━━━━━━━━━\n` +
                `📢 Channel : ✅ Terverifikasi\n` +
                `👥 Grup    : ✅ Terdaftar\n\n` +
                `Sekarang semua fitur bot sudah bisa kamu pakai.\n` +
                `Ketik *${prefix}menu* atau *${prefix}rp*.`;
        } else {
            body =
                `${st.text}\n\n` +
                `📌 Status kamu:\n` +
                `• Channel: ${st.channelOk ? '✅' : '❌'}\n` +
                `• Grup: ${st.groupOk ? '✅' : '❌'}`;
        }

        try {
            return void await sock.sendUniversalButton(from, {
                title: '🔐 VERIFIKASI AKSES',
                body,
                footer: config.footerText
            }, [button.quick('🔄 Cek Ulang', `${prefix}verify`)], m);
        } catch {
            return await reply(body);
        }
    }
};
