const payment = require('../../lib/billing/payment');
const promotions = require('../../lib/billing/promotions');
const rental = require('../../lib/billing/rental');
const { button } = require('../../lib/wa/rich');
const { parseDuration, formatDuration, rupiah, formatDateTime } = require('../../lib/core/utils');

const daysOf = (key) => Math.round(parseDuration(key) / 86400000);

module.exports = {
    name: 'Sewa Bot',
    command: ['sewabot', 'sewa', 'sewapay', 'ceksewa'],
    category: 'sewa',
    description: 'Sewa bot untuk grup — bayar pakai saldo, bot masuk otomatis',
    usage: '.sewabot [link grup] [durasi]',
    sewaExempt: true,
    async execute(sock, m, ctx) {
        const { from, command, args, text, isGroup, isOwner, isPremium, senderNumber, groupName, group, prefix, config, db, reply } = ctx;
        const S = config.sewa;

        if (sock.isJadibot) return await reply('❌ Sewa bot hanya lewat bot utama.');
        if (!S.enabled) return await reply('❌ Fitur sewa bot dinonaktifkan.');

        if (command === 'ceksewa') {
            if (isGroup) {
                const r = group?.rent;
                return await reply(rental.isActive(group)
                    ? `✅ *Sewa aktif*\n• Grup: ${groupName}\n• Penyewa: +${r.by}\n• Sejak: ${formatDateTime(new Date(r.since))}\n• Habis: ${r.expire ? formatDateTime(new Date(r.expire)) : 'Permanen'}`
                    : `❌ Grup ini belum menyewa bot (atau sudah habis).\nKetik *${prefix}sewabot* untuk menyewa.`);
            }
            const mine = Object.values(db.data.groups).filter((g) => g.rent?.by === senderNumber && rental.isActive(g));
            return await reply(mine.length
                ? `*🏷️ SEWA SAYA*\n\n` + mine.map((g, i) => `${i + 1}. ${g.name || g.id}\n   s/d ${g.rent.expire ? formatDateTime(new Date(g.rent.expire)) : 'Permanen'}`).join('\n\n')
                : `Kamu belum punya sewa aktif. Kirim *${prefix}sewabot <link grup>* untuk menyewa.`);
        }

        const free = (isOwner && S.freeForOwner) || (isPremium && S.freeForPremium);
        const inviteCode = rental.parseInviteCode(text);
        const durTok = args.find((a) => parseDuration(a));
        const linkSuffix = inviteCode ? ` https://chat.whatsapp.com/${inviteCode}` : '';
        const customHint = `\n\n_Durasi custom: ${prefix}sewabot ${isGroup ? '' : '<link> '}45d • ${prefix}sewabot ${isGroup ? '' : '<link> '}1y_`;

        if (command === 'sewapay' || durTok) {
            const key = String(durTok || args[0] || '').toLowerCase();
            const durationMs = parseDuration(key);
            const bad = payment.validateDuration(durationMs, S.price);
            if (bad) return await reply(`❌ ${bad}`);
            if (!isGroup && !inviteCode) return await reply(`❌ Kirim link grup dulu: *${prefix}sewabot https://chat.whatsapp.com/xxxx*`);

            let groupJid = isGroup ? from : '';
            let name = isGroup ? groupName : '';
            if (inviteCode) {
                try {
                    const info = await rental.inviteInfo(sock, inviteCode);
                    groupJid = info.id || '';
                    name = info.subject || '';
                } catch (err) { return await reply(`❌ ${err.message}`); }
            }

            try {
                const r = free
                    ? await rental.grant(sock, { groupJid: isGroup ? from : '', inviteCode: isGroup ? '' : inviteCode, owner: senderNumber, durationMs })
                    : await rental.charge(sock, { wa: senderNumber, groupJid: isGroup ? from : '', inviteCode: isGroup ? '' : inviteCode, owner: senderNumber, groupName: name, durationMs });
                const paid = !free ? `\n💸 Dibayar: *${rupiah(r.price)}*${r.discountPercent ? ` (diskon ${r.discountPercent}%)` : ''}` : '';
                return await reply(`✅ Bot aktif di *${r.name || name || 'grup'}* sampai *${formatDateTime(new Date(r.expire))}*.${paid}`);
            } catch (err) { return await reply(`❌ Gagal menyewa: ${err.message}`); }
        }

        const pkgRows = () => Object.entries(S.price.packages).map(([k, price]) => ({
            header: 'PAKET',
            title: `${k} • ${free ? 'GRATIS' : rupiah(promotions.quote('rent', price).price)}`.slice(0, 24),
            description: `${daysOf(k)} hari${free ? ' • GRATIS untukmu' : promotions.discount('rent') ? ` • Diskon ${promotions.discount('rent')}%` : ''}`,
            id: `${prefix}sewapay ${k}${linkSuffix}`
        }));

        const saldo = db.getUser(senderNumber).money || 0;
        if (isGroup) {
            const status = rental.isActive(group)
                ? `✅ Aktif s/d ${group.rent.expire ? formatDateTime(new Date(group.rent.expire)) : 'permanen'}\n_Memilih paket = memperpanjang (masa baru ditambahkan)._`
                : '❌ Belum menyewa';
            return await sock.sendUniversalButton(from, {
                title: '🏷️ SEWA BOT',
                body: `*Grup:* ${groupName}\n*Status:* ${status}\n*Saldo:* ${rupiah(saldo)}\n\n${payment.priceListText(prefix, S.price, 'HARGA SEWA', false, 'rent')}\n\nPilih paket di bawah — bayar otomatis pakai saldo.${customHint}`,
                footer: config.footerText
            }, [button.list('💰 Pilih Paket Sewa', [{ title: 'Paket Sewa', rows: pkgRows() }]), button.quick('ℹ️ Cek Status', `${prefix}ceksewa`)], m);
        }

        if (inviteCode) {
            let info;
            try { info = await rental.inviteInfo(sock, inviteCode); } catch (err) { return await reply(`❌ ${err.message}`); }
            return await sock.sendUniversalButton(from, {
                title: '🏷️ SEWA BOT',
                body: `*Grup:* ${info.subject || '-'}\n*Anggota:* ${info.size ?? '-'}\n*Saldo:* ${rupiah(saldo)}\n\n${payment.priceListText(prefix, S.price, 'HARGA SEWA', false, 'rent')}\n\nPilih paket di bawah. Setelah bayar, bot *masuk ke grup otomatis*.${customHint}`,
                footer: config.footerText
            }, [button.list('💰 Pilih Paket Sewa', [{ title: 'Paket Sewa', rows: pkgRows() }])], m);
        }

        await sock.sendUniversalButton(from, {
            title: '🏷️ SEWA BOT OTOMATIS',
            body: `*Cara sewa (bayar pakai saldo):*\n1. Kirim link grup:\n   *${prefix}sewabot https://chat.whatsapp.com/xxxx*\n2. Pilih paket lewat tombol\n3. Saldo dipotong otomatis\n4. Bot masuk grup & aktif sendiri\n\n_Atau ketik *${prefix}sewabot* langsung di grup yang bot-nya sudah ada, untuk perpanjang._\n\n*Saldo kamu:* ${rupiah(saldo)}\n${payment.priceListText(prefix, S.price, 'HARGA SEWA', false, 'rent')}`,
            footer: config.footerText
        }, [button.copy('📋 Salin Contoh Perintah', `${prefix}sewabot https://chat.whatsapp.com/`), button.quick('ℹ️ Sewa Saya', `${prefix}ceksewa`)], m);
    }
};
