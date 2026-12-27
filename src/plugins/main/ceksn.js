const state = require('../../lib/roleplay/state');
const { formatDateTime } = require('../../lib/core/utils');
const { button } = require('../../lib/wa/rich');

module.exports = {
    name: 'Cek SN',
    command: ['ceksn', 'ceksnku', 'sn'],
    category: 'main',
    description: 'Lihat SN pendaftaran kamu dengan tombol salin',
    usage: '.ceksn',
    limit: 0,
    async execute(sock, m, { from, prefix, user, config, reply }) {
        if (!user) return await reply('❌ Data user tidak tersedia.');
        if (!user.registered || !user.sn) {
            return await reply(
                `❌ Kamu belum terdaftar atau belum punya SN.\n` +
                `Daftar dulu: *${prefix}daftar Nama.Umur.L/P*\n` +
                `_Contoh: ${prefix}daftar Budi.17.L_`
            );
        }

        const body =
            `🪪 *CEK SN*\n` +
            `━━━━━━━━━━━━━━\n` +
            `👤 Nama   : ${user.regName || user.name || '-'}\n` +
            `⚧ Gender : ${state.genderLabel(user.gender)}\n` +
            `🎂 Umur   : ${user.age}\n` +
            `🔑 SN     : \`${user.sn}\`\n` +
            `📅 Sejak  : ${formatDateTime(new Date(user.regTime || Date.now()))}\n\n` +
            `_Tekan tombol di bawah untuk menyalin SN._`;

        try {
            return await sock.sendUniversalButton(from, {
                title: '🪪 CEK SN',
                body,
                footer: config.footerText
            }, [button.copy('📋 Salin SN', user.sn)], m);
        } catch {
            return await reply(`${body}\n\n*SN:* \`${user.sn}\``);
        }
    }
};
