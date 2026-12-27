const { button, buttonsToText } = require('../../lib/wa/rich');

const ownerPhone = (config) => String((config.ownerNumber || [])[0] || '6280000000');

function allButtons(prefix, config) {
    return [
        button.quick('Quick Reply', `${prefix}ping`),
        button.url('Buka Web', config.sourceUrl || 'https://chat.perchai.app'),
        button.copy('Copy Kode', 'FIXED-BUTTON-2026'),
        button.call('Telepon Owner', ownerPhone(config)),
        button.contact('Simpan Kontak', config.botName || 'IsseiMD', ownerPhone(config)),
        button.catalog('Lihat Katalog'),
        button.reminder('Ingatkan', `${prefix}ping`),
        button.sharePhone('Bagikan Nomor'),
        button.list('Pilih Menu', [{ title: 'Contoh List', rows: [
            { header: 'Menu', title: 'Menu Utama', description: 'Buka menu', id: `${prefix}menu` },
            { header: 'Info', title: 'Ping', description: 'Cek status bot', id: `${prefix}ping` }
        ] }]),
        button.location('Kirim Lokasi'),
        button.address('Isi Alamat'),
        button.webview('Buka Web', config.sourceUrl || 'https://chat.perchai.app'),
        button.cancelReminder('Batalkan'),
        button.requestPayment('Minta Bayar', 25000),
        button.sendPayment('Kirim Bayar', 25000),
        button.paymentReminder('Pengingat Bayar', 'inv/001'),
        button.product('Lihat Produk', 'PRODUK-001'),
        button.orderDetails('ORDER-CONTOH-001'),
        button.flow('Buka Flow', 'FLOW-CONTOH-001'),
        button.multiSelect('Pilih', [{ title: 'Contoh', rows: [{ title: 'Satu', id: 'satu' }] }]),
        button.groupInvite('Undang ke Grup'),
        button.paymentInfo('IDR', 25000),
        button.reviewAndPay('IDR', 50000, 'ORDER-CONTOH-001'),
        button.form('kontak_form', 'Form Kontak', [
            { name: 'nama', label: 'Nama', type: 'text', required: true },
            { name: 'pesan', label: 'Pesan', type: 'text', required: false }
        ])
    ];
}

module.exports = {
    name: 'Tes Semua Tombol',
    command: ['allbutton', 'buttons'],
    category: 'interactive',
    description: 'Uji semua tombol (default: quick + listMessage lintas klien • -native: semua native-flow • -raw: kartu raw proto)',
    usage: '.allbutton [-native|-raw]',

    async execute(sock, m, { from, prefix, config, args }) {
        const flag = (x) => args.some((a) => String(a).toLowerCase() === x);
        const native = flag('-native') || flag('--native');
        const raw = flag('-raw') || flag('--raw');
        const buttons = allButtons(prefix, config);
        const footer = config.footerText;

        if (raw) {
            await sock.sendRequestPhone(from, m);
            await sock.sendOrder(from, {
                orderId: 'CONTOH-001', orderTitle: 'Contoh Pesanan', itemCount: 1,
                total: 25000, currency: 'IDR', sellerJid: sock.user?.id || '', message: 'Contoh order raw proto'
            }, m);
            await sock.sendProduct(from, {
                productId: 'PRODUK-001', businessOwnerJid: sock.user?.id || '',
                title: 'Produk Contoh', description: 'Contoh kartu produk raw proto',
                price: 25000, currencyCode: 'IDR'
            }, m);
            await sock.reply(from, `Kirim *${prefix}allbutton -native* untuk tombol native-flow.`, m);
            return;
        }

        if (native) {
            // native-flow dibatasi 3 tombol per pesan; kirim per kelompok agar
            // SEMUA jenis tombol benar-benar diuji (bukan hanya 3 pertama).
            const send = async (title, body, list) => {
                for (let i = 0; i < list.length; i += 3) {
                    await sock.sendUniversalButton(from, {
                        title: i === 0 ? title : '',
                        body: i === 0 ? body : `Lanjutan ${title.toLowerCase()} (${i / 3 + 1})`,
                        footer, native: true,
                    }, list.slice(i, i + 3), m);
                }
            };

            await send(
                'NATIVE FLOW — INTERACTIVE',
                'Semua tombol di bawah memakai addon interactive. Klik untuk mencoba.',
                [
                    button.quick('Quick Reply', `${prefix}ping`),
                    button.url('Buka Web', config.sourceUrl || 'https://chat.perchai.app', true),
                    button.copy('Copy Kode', 'FIXED-BUTTON-2026'),
                    button.call('Telepon Owner', ownerPhone(config)),
                    button.contact('Simpan Kontak', config.botName || 'IsseiMD', ownerPhone(config)),
                    button.catalog('Lihat Katalog'),
                    button.reminder('Ingatkan', `${prefix}ping`),
                    button.sharePhone('Bagikan Nomor'),
                    button.list('Pilih Menu', [{ title: 'Contoh List', rows: [
                        { header: 'Menu', title: 'Menu Utama', description: 'Buka menu', id: `${prefix}menu` },
                        { header: 'Info', title: 'Ping', description: 'Cek status bot', id: `${prefix}ping` }
                    ] }])
                ]
            );
            await send('NATIVE FLOW — PAYMENT INFO', 'Contoh tombol detail pembayaran.', [button.paymentInfo('IDR', 25000)]);
            await send('NATIVE FLOW — REVIEW & PAY', 'Contoh tombol review & bayar.', [button.reviewAndPay('IDR', 50000, 'ORDER-CONTOH-001')]);
            await send('NATIVE FLOW — FORM', 'Contoh tombol form input.', [button.form('kontak_form', 'Form Kontak', [
                { name: 'nama', label: 'Nama', type: 'text', required: true },
                { name: 'pesan', label: 'Pesan', type: 'text', required: false }
            ])]);
            await send('NATIVE FLOW — LOKASI & ALAMAT', 'Contoh tombol lokasi & alamat.', [
                button.location('Kirim Lokasi'), button.address('Isi Alamat')
            ]);
            await send('NATIVE FLOW — WEBVIEW', 'Contoh tombol webview.', [
                button.webview('Buka Panel', config.sourceUrl || 'https://chat.perchai.app')
            ]);
            await send('NATIVE FLOW — PENGINGAT', 'Contoh tombol pengingat.', [
                button.reminder('Ingatkan', `${prefix}ping`), button.cancelReminder('Batalkan')
            ]);
            await send('NATIVE FLOW — PEMBAYARAN', 'Contoh tombol pembayaran.', [
                button.requestPayment('Minta Bayar', 25000), button.sendPayment('Kirim Bayar', 25000), button.paymentReminder('Pengingat Bayar', 'inv/001')
            ]);
            await send('NATIVE FLOW — LAINNYA', 'Produk, order, flow, multi-select, undangan grup.', [
                button.product('Lihat Produk', 'PRODUK-001'), button.orderDetails('ORDER-CONTOH-001'),
                button.flow('Buka Flow', 'FLOW-CONTOH-001'), button.groupInvite('Undang ke Grup'),
                button.multiSelect('Pilih', [{ title: 'Contoh', rows: [{ title: 'Satu', id: `${prefix}ping` }] }])
            ]);
            return;
        }

        await sock.sendLegacyButtons(from, {
            title: 'TOMBOL QUICK REPLY',
            body: 'Quick reply native-flow lewat zapo-js. Klik untuk mencoba.',
            footer
        }, [
            button.quick('Quick Reply', `${prefix}ping`),
            button.quick('Buka Menu', `${prefix}menu`),
            button.quick('Daftar', `${prefix}daftar`)
        ], m);

        await sock.sendListMenu(from, {
            title: 'LIST MENU',
            body: 'single_select native-flow — pilih salah satu.',
            footer
        }, [{ title: 'Menu Cepat', rows: [
            { title: ' Menu Utama', description: 'Buka menu bot', id: `${prefix}menu` },
            { title: ' Cek Ping', description: 'Status bot', id: `${prefix}ping` }
        ] }], m);

        const rest = buttons.slice(2);
        await sock.sendMessage(from, {
            text: `*TOMBOL LAINNYA (versi teks, tampil di semua WA)*\n\n${buttonsToText(rest)}\n\n_Copy/kontak/katalog/payment/form butuh native-flow. Coba: \`${prefix}allbutton -native\`_`
        }, { quoted: m });
    }
};
