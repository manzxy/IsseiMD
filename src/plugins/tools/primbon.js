const primbon = require('../../lib/services/primbon');

function usage(prefix) {
    return (
        `🔮 *PRIMBON JAWA*\n` +
        `━━━━━━━━━━━━━━\n` +
        `• \`${prefix}primbon weton DD-MM-YYYY\`\n` +
        `  Cek weton, neptu, watak, hari naas, dll.\n` +
        `• \`${prefix}primbon jodoh Nama1 DD-MM-YYYY | Nama2 DD-MM-YYYY\`\n` +
        `  Cek kecocokan jodoh dari 7 petung primbon.\n` +
        `• \`${prefix}primbon mimpi <kata/cerita>\`\n` +
        `  Cari tafsir mimpi.\n` +
        `• \`${prefix}primbon nama <nama>\`\n` +
        `  Cek arti nama.\n\n` +
        `*Contoh:*\n` +
        `${prefix}primbon weton 27-12-1998\n` +
        `${prefix}primbon jodoh Manzxy 27-12-1998 | Dewi 14-02-1999\n` +
        `${prefix}primbon mimpi ular masuk rumah\n` +
        `${prefix}primbon nama Manzxy\n\n` +
        `📚 Sumber: https://www.primbon.com\n` +
        `⚠️ _Hasil primbon adalah warisan budaya & hiburan, bukan kepastian nasib._`
    );
}

function parsePerson(raw, index) {
    const s = String(raw || '').trim();
    if (!s) return null;
    const dateRe = '(\\d{1,2}[\\/\\-.]\\d{1,2}[\\/\\-.]\\d{4}|\\d{4}-\\d{1,2}-\\d{1,2})';
    let name = '';
    let dateStr = '';
    let m = s.match(new RegExp(`^(.*?)[\\s,;-]*${dateRe}\\s*$`));
    if (m) {
        name = m[1].trim();
        dateStr = m[2];
    } else {
        m = s.match(new RegExp(`^${dateRe}[\\s,;-]*(.*)$`));
        if (!m) return null;
        dateStr = m[1];
        name = m[2].trim();
    }
    const date = primbon.parseDateInput(dateStr);
    if (!date) return null;
    name = name.replace(/[,;:\\-]+$/, '').trim().slice(0, 60) || `Orang ${index + 1}`;
    return { name, date };
}

function formatWeton(res) {
    const s = res.sections || {};
    const sec = (label, max) => (s[label] ? `\n\n*${label}*\n${primbon.clip(s[label], max)}` : '');
    return (
        `🔮 *PRIMBON WETON JAWA*\n` +
        `━━━━━━━━━━━━━━\n` +
        `🪷 *${res.title}*\n` +
        `🧮 *Weton:* ${res.weton}` +
        sec('Jumlah Neptu', 700) +
        sec('Watak Kelahiran', 900) +
        sec('Hari Naas', 200) +
        sec('Arah Hadap Rumah Yang Cocok', 200) +
        sec('Batu/Permata Yang Cocok', 400) +
        sec('Pekerjaan Yang Cocok', 500) +
        sec('Sifat Berkaitan Hubungan Bisnis', 700) +
        sec('Gambaran Rejeki (Hoki)', 700) +
        `\n\n📚 _Sumber: ${res.source}_\n` +
        `⚠️ _Primbon adalah warisan budaya & bahan renungan, bukan kepastian nasib._`
    );
}

function formatJodoh(res) {
    const [p1, p2] = res.people || [];
    const sm = res.summary || {};
    const lines = [
        `💞 *RAMALAN JODOH PRIMBON*`,
        `━━━━━━━━━━━━━━`,
        `👤 *${p1?.name || '-'}*`,
        `   🗓️ ${p1?.birth || '-'}`,
        `👤 *${p2?.name || '-'}*`,
        `   🗓️ ${p2?.birth || '-'}`,
        ``,
        `💫 *Kecocokan:* ${sm.stars || '-'} (${sm.average || '-'}/5)`,
        `📊 *Persentase:* ${sm.percent || '-'}`,
        `🏆 *Total skor:* ${sm.totalScore || '-'}`,
        ``,
        `📜 *7 Petung Perjodohan*`
    ];
    for (const it of res.petung || []) {
        lines.push(``, `${it.no}. *${it.basis}*`, primbon.clip(it.desc, 260), `_${it.score}_`);
    }
    lines.push(``, `📚 _Sumber: ${res.source}_`, `⚠️ _Hasil primbon bukan patokan mutlak; komunikasi & saling menghargai tetap utama._`);
    return lines.join('\n');
}

function formatMimpi(res) {
    if (!res.items?.length) {
        return (
            `🔮 *TAFSIR MIMPI*\n` +
            `━━━━━━━━━━━━━━\n` +
            `🛏️ Mimpi: *${res.query}*\n\n` +
            `❌ Tafsir tidak ditemukan.\n` +
            `Coba kata kunci lain, misalnya: *ular*, *air*, *rumah*, *terbang*.\n\n` +
            `📚 _Sumber: ${res.source}_`
        );
    }
    const items = res.items.slice(0, 5).map((it, i) => (
        `${i + 1}. *${it.title}*` + (it.score ? `\n   _${it.score}_` : '') + `\n   ${primbon.clip(it.meaning, 280)}`
    )).join('\n\n');
    return (
        `🔮 *TAFSIR MIMPI*\n` +
        `━━━━━━━━━━━━━━\n` +
        `🛏️ Mimpi: *${res.query}*\n` +
        (res.info ? `_${primbon.clip(res.info, 200)}_\n` : '') +
        `\n${items}\n\n` +
        `📚 _Sumber: ${res.source}_`
    );
}

function formatNama(res, fallbackName) {
    return (
        `🔮 *ARTI NAMA*\n` +
        `━━━━━━━━━━━━━━\n` +
        `👤 *${res.name || fallbackName}*\n\n` +
        `${primbon.clip(res.text, 1800)}\n\n` +
        `📚 _Sumber: ${res.source}_`
    );
}

module.exports = {
    name: 'Primbon Jawa',
    command: ['primbon', 'weton', 'primbonjawa'],
    category: 'tools',
    description: 'Cek weton, ramalan jodoh, tafsir mimpi, dan arti nama dari primbon.com',
    usage: '.primbon [weton|jodoh|mimpi|nama] ...',
    limit: 0,
    async execute(sock, m, ctx) {
        const { command, args, prefix, reply } = ctx;
        const sub = command === 'weton' ? 'weton' : String(args[0] || '').toLowerCase();
        const rest = command === 'weton' ? args.join(' ').trim() : args.slice(1).join(' ').trim();

        if (!sub || sub === 'help' || sub === 'bantuan') return await reply(usage(prefix));
        if (sub !== 'weton' && sub !== 'jodoh' && sub !== 'mimpi' && sub !== 'nama' && sub !== 'artinama') return await reply(usage(prefix));

        if (sub === 'weton') {
            if (!rest) return await reply(`Format: *${prefix}primbon weton DD-MM-YYYY*\nContoh: *${prefix}primbon weton 27-12-1998*`);
            if (!primbon.parseDateInput(rest)) return await reply('❌ Tanggal tidak valid. Gunakan format *DD-MM-YYYY*, mis. *27-12-1998*.');
            try {
                const res = await primbon.weton(rest);
                return await reply(formatWeton(res));
            } catch (err) {
                return await reply(`❌ Gagal mengambil data primbon weton: ${err.message}`);
            }
        }

        if (sub === 'jodoh') {
            if (!rest) return await reply(`Format: *${prefix}primbon jodoh Nama1 DD-MM-YYYY | Nama2 DD-MM-YYYY*\nContoh: *${prefix}primbon jodoh Manzxy 27-12-1998 | Dewi 14-02-1999*`);
            const parts = rest.split(/\s*\|\s*|\n+/).map((x) => x.trim()).filter(Boolean);
            if (parts.length !== 2) return await reply(`❌ Format harus dua orang dipisah *|*.\nContoh: *${prefix}primbon jodoh Manzxy 27-12-1998 | Dewi 14-02-1999*`);
            const p1 = parsePerson(parts[0], 0);
            const p2 = parsePerson(parts[1], 1);
            if (!p1 || !p2) return await reply(`❌ Nama atau tanggal lahir tidak valid.\nFormat: *Nama DD-MM-YYYY | Nama DD-MM-YYYY*`);
            try {
                const res = await primbon.jodoh({ name1: p1.name, date1: p1.date, name2: p2.name, date2: p2.date });
                return await reply(formatJodoh(res));
            } catch (err) {
                return await reply(`❌ Gagal mengambil ramalan jodoh: ${err.message}`);
            }
        }

        if (sub === 'mimpi') {
            if (rest.length < 2) return await reply(`Format: *${prefix}primbon mimpi <kata/cerita>*\nContoh: *${prefix}primbon mimpi ular masuk rumah*`);
            try {
                const res = await primbon.mimpi(rest);
                return await reply(formatMimpi(res));
            } catch (err) {
                return await reply(`❌ Gagal mengambil tafsir mimpi: ${err.message}`);
            }
        }

        const name = rest;
        if (!name) return await reply(`Format: *${prefix}primbon nama <nama>*\nContoh: *${prefix}primbon nama Manzxy*`);
        try {
            const res = await primbon.artiNama(name);
            return await reply(formatNama(res, name));
        } catch (err) {
            return await reply(`❌ Gagal mengambil arti nama: ${err.message}`);
        }
    },
    _usage: usage,
    _parsePerson: parsePerson,
    _formatWeton: formatWeton,
    _formatJodoh: formatJodoh,
    _formatMimpi: formatMimpi,
    _formatNama: formatNama
};
