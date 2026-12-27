/**
 * DIAGNOSTIK TOMBOL (owner only) — kirim beberapa varian tombol dengan label
 * A–E dalam satu kali jalan, supaya bisa diketahui varian mana yang dirender
 * WhatsApp: native vs listMessage, dan pengaruh node <bot biz_bot="1"/>.
 *
 * Pemakaian: .btntest   → lalu laporkan huruf mana yang muncul.
 * Hapus file ini setelah masalah tombol selesai.
 */
const config = require('../../config');
const { button } = require('../../lib/wa/rich');
const { proto, generateMessageID } = require('../../lib/wa/waCompat');

/** Susun interactiveMessage native-flow mentah. */
const native = (buttons, body) => ({
    interactiveMessage: proto.Message.InteractiveMessage.create({
        body: proto.Message.InteractiveMessage.Body.create({ text: body }),
        footer: proto.Message.InteractiveMessage.Footer.create({ text: config.footerText }),
        nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
            buttons,
            messageVersion: 1,
        }),
    }),
});

/** Jalankan fn dengan config.button.botNode sementara. */
async function withBotNode(value, fn) {
    const prev = config.button?.botNode;
    if (config.button) config.button.botNode = value;
    try { return await fn(); }
    finally { if (config.button) config.button.botNode = prev; }
}

const kirimNative = (sock, from, msg, quoted) =>
    sock.relayMessage(from, msg, { messageId: generateMessageID(), ...(quoted ? { quoted } : {}) });

module.exports = {
    name: 'Tes Tombol Diagnostik',
    command: ['btntest', 'tesbtn'],
    category: 'interactive',
    owner: true,
    description: 'Diagnostik: kirim varian tombol A–E untuk cek mana yang muncul di WhatsApp',
    usage: '.btntest',

    async execute(sock, m, { from }) {
        const hasil = [];

        // A · native quick_reply + node bot
        await withBotNode('force', () => kirimNative(sock, from,
            native([button.quick('Tombol A', `${config.prefix}ping`)], 'A · native quick_reply + bot node'), m));
        hasil.push('A');

        // B · native quick_reply tanpa node bot
        await withBotNode(false, () => kirimNative(sock, from,
            native([button.quick('Tombol B', `${config.prefix}ping`)], 'B · native quick_reply tanpa bot node'), m));
        hasil.push('B');

        // C · native cta_url tanpa node bot
        await withBotNode(false, () => kirimNative(sock, from,
            native([button.url('Tombol C', config.sourceUrl || 'https://zapo.to')], 'C · native cta_url tanpa bot node'), m));
        hasil.push('C');

        // D · listMessage lama tanpa node bot
        await withBotNode(false, () => sock.sendMessage(from, {
            listMessage: {
                title: 'Tes D',
                description: 'D · listMessage lama tanpa bot node',
                buttonText: 'Pilih',
                footerText: config.footerText,
                listType: 1,
                sections: [{ title: 'Tes', rows: [
                    { rowId: `${config.prefix}ping`, title: 'Ping' },
                    { rowId: `${config.prefix}menu`, title: 'Menu' },
                ] }],
            },
        }, { quoted: m }));
        hasil.push('D');

        // E · native single_select tanpa node bot
        await withBotNode(false, () => kirimNative(sock, from,
            native([button.list('Pilih E', [{ title: 'Tes', rows: [
                { title: 'Ping', id: `${config.prefix}ping` },
                { title: 'Menu', id: `${config.prefix}menu` },
            ] }])], 'E · native single_select tanpa bot node'), m));
        hasil.push('E');

        await sock.reply(from, `🧪 Diagnostik tombol terkirim: *${hasil.join(', ')}*.\n\nLaporkan huruf mana yang benar-benar muncul di WhatsApp (dan apakah teks A–E-nya ikut muncul).`, m);
    },
};
