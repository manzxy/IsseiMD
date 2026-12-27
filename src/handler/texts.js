/**
 * TEKS BOT — semua kalimat balasan handler dikumpulkan di sini.
 * Ubah kalimatnya di satu tempat; plugin memakainya lewat ctx.texts.
 * Kelompok: penolakan umum • limit • premium • pendaftaran • panggilan • deteksi grup
 */
const config = require('../config');
const { formatDateTime, formatDuration, truncate } = require('../lib/core/utils');

/*
 * SUSUNAN TEKS (dipakai di semua balasan supaya konsisten & gampang dipahami):
 *   1. Judul tebal berawalan emoji          →  *🔐 BELUM TERDAFTAR*
 *   2. Satu kalimat: apa yang terjadi        →  Kamu perlu daftar dulu.
 *   3. "Cara:" bernomor / "Info:" berpoin    →  1. Ketik ...
 *   4. "Contoh:" satu baris siap salin       →  *.daftar Budi.17.L*
 */
const blok = (judul, ...bagian) => [`*${judul}*`, ...bagian.filter(Boolean)].join('\n\n');
const cara = (kepala, langkah) => `*${kepala}*\n${langkah.map((x, i) => `${i + 1}. ${x}`).join('\n')}`;
const info = (kepala, baris) => `*${kepala}*\n${baris.map((x) => `• ${x}`).join('\n')}`;
const genderName = (gender) => gender === 'male' ? 'Laki-laki' : gender === 'female' ? 'Perempuan' : 'Belum diisi';

const TEXT = {
    /* ── penolakan umum ── */
    rootOwnerOnly: blok('❌ KHUSUS ROOT OWNER', 'Perintah ini hanya bisa dipakai *Root Owner* bot utama.'),
    ownerOnly: blok('❌ KHUSUS OWNER', 'Perintah ini hanya bisa dipakai *Owner* bot.'),
    groupOnly: blok('❌ KHUSUS GRUP', 'Perintah ini hanya bisa dipakai di dalam *grup*.', 'Buka grup lalu kirim ulang perintahnya.'),
    privateOnly: blok('❌ KHUSUS CHAT PRIBADI', 'Perintah ini hanya bisa dipakai di *chat pribadi* dengan bot.', 'Kirim perintahnya lewat chat pribadi.'),
    adminOnly: blok('❌ KHUSUS ADMIN GRUP', 'Perintah ini hanya bisa dipakai *admin grup*.'),
    botAdminOnly: blok('❌ BOT BELUM JADI ADMIN', 'Bot perlu jadi *admin grup* untuk menjalankan perintah ini.', cara('Cara:', ['Buka info grup', 'Jadikan bot sebagai admin', 'Kirim ulang perintahnya'])),
    busy: blok('⏳ BOT SEDANG SIBUK', 'Antrean perintah sedang penuh.', 'Coba lagi beberapa detik lagi.'),
    mediaRecovering: blok('🔄 KONEKSI MEDIA DISAMBUNG ULANG', 'Bot sedang memulihkan koneksi unggah media secara otomatis.', 'Kirim ulang perintahmu dalam beberapa detik.'),
    commandError: (command, message) => blok(
        `❌ PERINTAH .${command} GAGAL`,
        `*Penyebab:*\n\`\`\`${String(message).slice(0, 300)}\`\`\``,
        info('Yang bisa dicoba:', ['Kirim ulang perintahnya', 'Cek format penulisan perintah', 'Masih gagal? Lapor ke owner bot'])
    ),
    sewaRequired: (prefix) => blok(
        '🏷️ GRUP BELUM MENYEWA BOT',
        'Bot hanya melayani perintah di grup yang sudah disewa.',
        cara('Cara sewa:', [`Ketik *${prefix}sewabot* di grup ini`, 'Atau kirim link grup ke bot lewat chat pribadi'])
    ),

    /* ── limit ── */
    limitTitle: '🎟️ LIMIT HARIAN HABIS',
    limitBody: (used, max) => [
        `Limit kamu hari ini sudah terpakai *${used}/${max}*.`,
        'Limit direset otomatis setiap tengah malam.',
        info('Mau tanpa batas?', ['⭐ *Premium* = limit *UNLIMITED*', 'Jadibot gratis']),
    ].join('\n\n'),

    /* ── premium ── */
    premiumTitle: '⭐ FITUR PREMIUM',
    premiumBody: (feature, prefix) => [
        `Fitur *${feature}* hanya untuk pengguna *Premium* ⭐`,
        info('Keuntungan Premium:', ['Limit harian *UNLIMITED*', 'Jadibot gratis', 'Akses semua fitur premium']),
        `*Harga:* mulai *Rp${Number(config.premium?.price?.perHour || 1000).toLocaleString('id-ID')}/jam* atau *Rp${Number(config.premium?.price?.perDay || 2000).toLocaleString('id-ID')}/hari*`,
        `*Beli:* ketik *${prefix}buyprem*`,
    ].join('\n\n'),
    premiumActive: (user) => blok('⭐ PREMIUM AKTIF', info('Status:', [`Berakhir : ${user?.premium?.expire ? formatDateTime(new Date(user.premium.expire)) : 'Permanen'}`, 'Limit    : UNLIMITED'])),
    premiumInactive: (prefix) => blok('🆓 KAMU BELUM PREMIUM', `Beli premium dengan mengetik *${prefix}buyprem*`),

    /* ── pendaftaran ── */
    registerRequired: (prefix) => blok(
        '🔐 KAMU BELUM TERDAFTAR',
        'Daftar dulu sebelum memakai fitur ini.',
        cara('Cara daftar:', [`Ketik *${prefix}daftar Nama.Umur.L/P*`, 'Tunggu bot membalas "Pendaftaran berhasil"']),
        `*Contoh:*\n*${prefix}daftar Budi.17.L*`
    ),
    registerDisabled: blok('❌ PENDAFTARAN DINONAKTIFKAN', 'Fitur pendaftaran sedang dimatikan oleh owner.'),
    registerUsage: (prefix, min, max) => blok(
        '📝 PENDAFTARAN',
        `*Format:*\n*${prefix}daftar nama.umur.gender*`,
        `*Contoh:*\n*${prefix}daftar Budi.17.L*\n*${prefix}daftar Siti.17.P*`,
        info('Aturan:', ['Nama 2–25 karakter (huruf, angka, spasi)', `Umur ${min}–${max} tahun`, 'Gender: L (laki-laki) atau P (perempuan)'])
    ),
    registerAlready: (user, prefix) => blok(
        '✅ KAMU SUDAH TERDAFTAR',
        info('Data kamu:', [`Nama   : ${user.regName || user.name || '-'}`, `Umur   : ${user.age}`, `Gender : ${genderName(user.gender)}`, `SN     : ${user.sn}`]),
        user.gender ? '' : `*Gender belum diisi:*\n*${prefix}setgender L* atau *${prefix}setgender P*`,
        `*Hapus pendaftaran:*\n*${prefix}unreg ${user.sn}*`
    ),
    registerBadFormat: (prefix) => blok('❌ FORMAT SALAH', `*Format:*\n*${prefix}daftar nama.umur.gender*`, `*Contoh:*\n*${prefix}daftar Budi.17.L*`),
    registerBadName: blok('❌ NAMA TIDAK VALID', 'Pakai 2–25 karakter: huruf, angka, atau spasi.'),
    registerBadAge: (min, max) => blok('❌ UMUR TIDAK VALID', `Umur harus berupa angka antara *${min}* dan *${max}*.`),
    registerBadGender: (prefix) => blok('❌ GENDER TIDAK VALID', `Gunakan *L* untuk laki-laki atau *P* untuk perempuan.\n*Contoh:* *${prefix}daftar Budi.17.L* · *${prefix}daftar Siti.17.P*`),
    registerSuccess: (user, prefix) => blok(
        '✅ PENDAFTARAN BERHASIL',
        `╭───「 🪪 *DATA KAMU* 」\n│ Nama   : ${user.regName}\n│ Umur   : ${user.age}\n│ Gender : ${genderName(user.gender)}\n│ Nomor  : +${user.number}\n│ SN     : ${user.sn}\n│ Waktu  : ${formatDateTime(new Date(user.regTime))}\n╰────────────────────────`,
        `_Simpan SN-mu, dipakai untuk *${prefix}unreg*._`,
        `*Langkah berikutnya:* ketik *${prefix}menu*`
    ),
    setGenderUsage: (prefix) => blok(
        '⚧ GANTI GENDER',
        `*Format:*\n*${prefix}setgender L/P*`,
        `*Contoh:*\n*${prefix}setgender L* — laki-laki\n*${prefix}setgender P* — perempuan`
    ),
    setGenderBad: blok('❌ GENDER TIDAK VALID', 'Gunakan *L* untuk laki-laki atau *P* untuk perempuan.'),
    setGenderSuccess: (user, prefix) => blok(
        '✅ GENDER DISIMPAN',
        info('Data kamu:', [`Nama   : ${user.regName || user.name || '-'}`, `Gender : ${genderName(user.gender)}`]),
        `_Roleplay akan menyesuaikan dengan gender ini. Lihat menu: *${prefix}menu*_`
    ),
    unregNotRegistered: (prefix) => blok('❌ KAMU BELUM TERDAFTAR', `Daftar dengan mengetik *${prefix}daftar nama.umur.gender*`),
    unregUsage: (prefix) => blok('🗑️ HAPUS PENDAFTARAN', `*Format:*\n*${prefix}unreg <SN>*`, `SN ada di pesan pendaftaran, atau cek lewat *${prefix}cekdaftar*.`),
    unregWrongSn: blok('❌ SN SALAH', 'Pendaftaran *tidak* dihapus. Periksa lagi SN-mu.'),
    unregSuccess: blok('🗑️ PENDAFTARAN DIHAPUS', 'Datamu sudah dihapus dari database bot.'),
    cekDaftar: (user) => blok(
        '🪪 STATUS PENDAFTARAN',
        user.registered
            ? info('Status: ✅ Terdaftar', [`Nama   : ${user.regName}`, `Umur   : ${user.age}`, `Gender : ${genderName(user.gender)}`, `SN     : ${user.sn}`, `Sejak  : ${formatDateTime(new Date(user.regTime))}`])
            : 'Status: ❌ Belum terdaftar'
    ),

    /* ── panggilan ── */
    antiCall: '📵 Maaf, bot tidak bisa menerima panggilan. Panggilanmu ditolak otomatis.\nKirim pesan teks saja ya.',

    /* ── deteksi perubahan grup ── */
    detectOn: '🟢 *Deteksi perubahan grup* diaktifkan.\nBot akan memberi tahu bila ada perubahan nama, deskripsi, pengaturan, admin, dll.',
    detectOff: '🔴 *Deteksi perubahan grup* dimatikan.',
    detectPromote: (who, by) => `👑 ${who} dijadikan *admin*${by ? ` oleh ${by}` : ''}.`,
    detectDemote: (who, by) => `⬇️ ${who} dicopot dari *admin*${by ? ` oleh ${by}` : ''}.`,
    detectAdd: (who, by) => `➕ ${who} ditambahkan ke grup${by ? ` oleh ${by}` : ''}.`,
    detectJoin: (who) => `➕ ${who} bergabung ke grup.`,
    detectLeave: (who) => `🚪 ${who} keluar dari grup.`,
    detectKick: (who, by) => `🚫 ${who} dikeluarkan dari grup${by ? ` oleh ${by}` : ''}.`,
    detectJoinRequest: (who, action) => ({ created: `📨 ${who} meminta bergabung ke grup.`, revoked: `↩️ ${who} membatalkan permintaan bergabung.`, rejected: `❎ Permintaan bergabung ${who} ditolak.` }[action] || ''),
    detectSubject: (name, by) => `✏️ Nama grup diubah menjadi *${name}*${by ? ` oleh ${by}` : ''}.`,
    detectDesc: (desc, by) => `📝 Deskripsi grup ${desc ? `diubah${by ? ` oleh ${by}` : ''}:\n${truncate(desc, 300)}` : `dihapus${by ? ` oleh ${by}` : ''}`}.`,
    detectIcon: (by) => `🖼️ Foto grup diubah${by ? ` oleh ${by}` : ''}.`,
    detectAnnounce: (on, by) => on ? `🔒 Hanya *admin* yang boleh mengirim pesan${by ? ` (diatur ${by})` : ''}.` : `🔓 *Semua member* boleh mengirim pesan${by ? ` (diatur ${by})` : ''}.`,
    detectRestrict: (on, by) => on ? `🔒 Hanya *admin* yang boleh mengubah info grup${by ? ` (diatur ${by})` : ''}.` : `🔓 *Semua member* boleh mengubah info grup${by ? ` (diatur ${by})` : ''}.`,
    detectEphemeral: (sec, by) => sec ? `⌛ Pesan sementara diaktifkan (${formatDuration(sec * 1000)})${by ? ` oleh ${by}` : ''}.` : `⌛ Pesan sementara dimatikan${by ? ` oleh ${by}` : ''}.`,
    detectInvite: (by) => `🔗 Link undangan grup direset${by ? ` oleh ${by}` : ''}.`,
    detectApproval: (on, by) => `🛂 Persetujuan admin untuk bergabung *${on ? 'AKTIF' : 'NONAKTIF'}*${by ? ` (diatur ${by})` : ''}.`,
    detectMemberAdd: (all, by) => `👥 Yang boleh menambah anggota: *${all ? 'semua member' : 'hanya admin'}*${by ? ` (diatur ${by})` : ''}.`
};


module.exports = TEXT;
