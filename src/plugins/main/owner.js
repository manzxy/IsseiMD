module.exports = {
    name: 'Kontak Owner',
    command: ['owner', 'creator'],
    category: 'main',
    description: 'Kontak owner bot',

    async execute(sock, m, { from, config }) {
        const num = config.ownerNumber[0] || '6281234567890';

        const text = `
乂  *OWNER CONTACT*

Halo! 👋 Terima kasih telah menggunakan *${config.botName}*.

Jika ada pertanyaan, kendala, saran, atau keperluan lainnya mengenai bot ini, silakan hubungi owner melalui kontak di bawah.

┏━━「 👑 OWNER INFO 」
┃
┣ ✦ Nama : ${config.ownerName}
┣ ✦ Nomor : +${num}
┣ ✦ Brand : ${config.pairingPrefix}
┃
┗━━━━━━━━━━━━━━

Terima kasih telah mendukung dan menggunakan *${config.botName}*.

_© ${config.botName} • Official Owner Contact_
        `.trim();

        await sock.sendMessage(from, {
            text,
            contacts: {
                displayName: config.ownerName,
                contacts: [{
                    displayName: config.ownerName,
                    vcard: `BEGIN:VCARD
VERSION:3.0
FN:${config.ownerName}
TEL;type=CELL;type=VOICE;waid=${num}:+${num}
END:VCARD`
                }]
            }
        }, { quoted: m });
    }
};
