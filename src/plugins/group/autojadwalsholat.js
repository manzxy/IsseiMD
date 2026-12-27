const prayer = require('../../lib/services/prayerTimes');
const { button } = require('../../lib/wa/rich');
const { formatDuration } = require('../../lib/core/utils');

const PRAYER_ALIAS = {
    subuh: 'subuh', fajr: 'subuh',
    dzuhur: 'dzuhur', zuhur: 'dzuhur', dhuhur: 'dzuhur', dhuhr: 'dzuhur',
    ashar: 'ashar', asr: 'ashar',
    maghrib: 'maghrib', magrib: 'maghrib',
    isya: 'isya', isha: 'isya'
};

const statusIcon = (v) => (v ? '🟢 AKTIF' : '🔴 OFF');

function usage(prefix) {
    return (
        `🕌 *AUTO JADWAL SHOLAT*\n` +
        `━━━━━━━━━━━━━━\n` +
        `• \`${prefix}autojadwalsholat\` — lihat status & jadwal hari ini\n` +
        `• \`${prefix}autojadwalsholat on\` / \`off\` — aktif/matikan di grup ini\n` +
        `• \`${prefix}autojadwalsholat kota <id|nama>\` — atur kota\n` +
        `• \`${prefix}autojadwalsholat jadwal\` — jadwal hari ini\n` +
        `• \`${prefix}autojadwalsholat audio on|off|<1-21>\` — atur audio adzan\n` +
        `• \`${prefix}autojadwalsholat test [subuh|dzuhur|ashar|maghrib|isya]\` — kirim contoh\n` +
        `• \`${prefix}autojadwalsholat sumber\` — sumber data\n\n` +
        `_Jadwal: Bimas Islam Kemenag via api.myquran.com • Audio: IslamCan.com_`
    );
}

function sources(prefix) {
    const cfg = prayer.settings();
    return (
        `📚 *SUMBER DATA AUTO JADWAL SHOLAT*\n` +
        `━━━━━━━━━━━━━━\n` +
        `🕌 *Jadwal sholat*\n` +
        `• Layanan: ${cfg.cityApi.replace('/kota/semua', '')}\n` +
        `• Endpoint jadwal: \`${cfg.scheduleApi}\`\n` +
        `• Data asli: Bimas Islam Kementerian Agama RI\n` +
        `• Dokumentasi EQuran.id: https://equran.id/apidev/shalat\n\n` +
        `🔔 *Audio adzan*\n` +
        `• Halaman: https://islamcan.com/audio/adhan/\n` +
        `• Template: \`${cfg.audioUrlTemplate}\`\n` +
        `• Pilihan: 1–21 (azan1.mp3 s/d azan21.mp3)\n\n` +
        `_Catatan: audio diambil dari IslamCan.com saat jadwal berbunyi. Untuk penggunaan komersial, baca halaman copyright sumber._`
    );
}

async function buildStatus(group, prefix) {
    const cfg = prayer.settings();
    const rec = prayer.groupSettings(group, false);
    const cityId = rec?.cityId || cfg.defaultCityId;
    const cityName = rec?.cityName || cfg.defaultCityName;
    const enabled = Boolean(rec?.enabled);
    const audioOn = rec?.audio !== false;
    const audioIndex = Number(rec?.audioIndex) || cfg.audioIndex;
    let schedule = null;
    let error = '';
    try { schedule = await prayer.getSchedule(cityId); } catch (err) { error = err?.message || String(err); }

    const next = schedule ? prayer.nextPrayer(schedule) : null;
    const rows = [
        `Status  : ${statusIcon(enabled)}`,
        `Kota    : *${schedule?.cityName || cityName || '-'}* (${cityId})`,
        schedule ? `Provinsi: ${schedule.province || '-'}` : '',
        schedule ? `Zona    : *${prayer.timezoneLabel(schedule.timezone)}*` : '',
        `Audio   : ${audioOn ? `🔔 ON (azan${audioIndex}.mp3)` : '🔕 OFF'}`,
        `Terakhir: ${rec?.lastSentAt ? new Date(rec.lastSentAt).toLocaleString('id-ID', { timeZone: schedule?.timezone || 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) : '-'}`,
        next ? `Berikutnya: *${next.label}* ${next.time} (${formatDuration(Math.max(60000, next.ms))})` : ''
    ].filter(Boolean);

    let body = `🕌 *AUTO JADWAL SHOLAT*\n━━━━━━━━━━━━━━\n${rows.join('\n')}\n`;
    if (error) body += `\n⚠️ Gagal mengambil jadwal: ${error}\n_Ketik *${prefix}autojadwalsholat on* untuk mencoba lagi._`;
    else if (schedule) body += `\n${prayer.formatSchedule(schedule)}`;
    return body;
}

module.exports = {
    name: 'Auto Jadwal Sholat',
    command: ['autojadwalsholat', 'autosholat', 'jadwalsholat', 'sholat'],
    category: 'group',
    description: 'Kirim jadwal sholat otomatis ke grup lengkap dengan audio adzan',
    usage: '.autojadwalsholat [on|off|kota <id|nama>|jadwal|audio <on|off|1-21>|test [sholat]|sumber]',
    group: true,
    admin: true,
    limit: 0,
    async execute(sock, m, ctx) {
        const { from, args, prefix, group, db: dbx, reply, config: botConfig } = ctx;
        const cfg = prayer.settings();
        const sub = String(args[0] || '').toLowerCase();
        const rest = args.slice(1).join(' ').trim();
        const footer = botConfig?.footerText || 'IsseiMD • Button & Rich Engine';

        if (sub === 'on') {
            const rec = prayer.groupSettings(group, true);
            if (!rec.cityId) { rec.cityId = cfg.defaultCityId; rec.cityName = cfg.defaultCityName; }
            rec.enabled = true;
            dbx.markDirty();
            let note = '';
            try {
                const schedule = await prayer.getSchedule(rec.cityId);
                if (schedule.cityName) { rec.cityName = schedule.cityName; dbx.markDirty(); }
                note = `\n\n📍 Kota: *${schedule.cityName}*\n🔔 Audio: ${rec.audio !== false ? `ON (azan${rec.audioIndex}.mp3)` : 'OFF'}\n⏱️ Cek jadwal setiap ${cfg.tickSec} detik.`;
            } catch (err) {
                note = `\n\n⚠️ Kota tersimpan, tapi jadwal belum bisa diambil sekarang: ${err.message}`;
            }
            return await reply(`🟢 *AUTO JADWAL SHOLAT AKTIF* di grup ini.${note}\n\nCoba: *${prefix}autojadwalsholat test*`);
        }

        if (sub === 'off') {
            const rec = prayer.groupSettings(group, true);
            rec.enabled = false;
            dbx.markDirty();
            return await reply('🔴 *AUTO JADWAL SHOLAT DIMATIKAN* di grup ini.');
        }

        if (sub === 'kota' || sub === 'city' || sub === 'daerah') {
            if (!rest) return await reply(`Format: *${prefix}autojadwalsholat kota <id|nama>*\nContoh: *${prefix}autojadwalsholat kota 1301* atau *${prefix}autojadwalsholat kota bandung*`);
            let found;
            try { found = await prayer.findCity(rest); }
            catch (err) { return await reply(`❌ Gagal mengambil daftar kota: ${err.message}`); }
            if (!found.exact) {
                if (!found.matches.length) return await reply(`❌ Kota *${rest}* tidak ditemukan.\nCoba nama lain, mis. *bandung*, *surabaya*, *jakarta*.`);
                const lines = found.matches.slice(0, 20).map((c) => `• \`${c.id}\` — ${c.name}`);
                if (found.matches.length > 20) lines.push(`_...dan ${found.matches.length - 20} kota lainnya_`);
                return await reply(`🔎 *HASIL PENCARIAN KOTA*\n━━━━━━━━━━━━━━\n${lines.join('\n')}\n\nPilih dengan: *${prefix}autojadwalsholat kota <id>*`);
            }
            const rec = prayer.groupSettings(group, true);
            rec.cityId = found.exact.id;
            rec.cityName = found.exact.name;
            rec.lastSentKey = '';
            dbx.markDirty();
            let detail = '';
            try {
                const schedule = await prayer.getSchedule(rec.cityId);
                if (schedule.cityName) { rec.cityName = schedule.cityName; dbx.markDirty(); }
                detail = `\n\n${prayer.formatSchedule(schedule)}`;
            } catch (err) {
                detail = `\n\n⚠️ Jadwal belum bisa diambil sekarang: ${err.message}`;
            }
            return await reply(`✅ Kota diatur ke *${found.exact.name}* (${found.exact.id}).${detail}`);
        }

        if (sub === 'audio' || sub === 'adzan') {
            const rec = prayer.groupSettings(group, true);
            const arg = String(args[1] || '').toLowerCase();
            if (arg === 'on' || arg === 'off') {
                rec.audio = arg === 'on';
                dbx.markDirty();
                return await reply(`${rec.audio ? '🔔' : '🔕'} Audio adzan *${rec.audio ? 'DIAKTIFKAN' : 'DIMATIKAN'}* di grup ini.`);
            }
            if (/^\d+$/.test(arg)) {
                const idx = Number(arg);
                if (idx < 1 || idx > 21) return await reply('❌ Pilih audio adzan antara 1–21.');
                rec.audio = true;
                rec.audioIndex = idx;
                dbx.markDirty();
                return await reply(`✅ Audio adzan diatur ke *azan${idx}.mp3* dan diaktifkan.\nCoba: *${prefix}autojadwalsholat test*`);
            }
            return await reply(`🔔 Audio adzan: *${rec.audio !== false ? 'ON' : 'OFF'}* (azan${rec.audioIndex}.mp3)\n\n• \`${prefix}autojadwalsholat audio on\`\n• \`${prefix}autojadwalsholat audio off\`\n• \`${prefix}autojadwalsholat audio 1-21\`\n• \`${prefix}autojadwalsholat test\` — kirim contoh`);
        }

        if (sub === 'jadwal' || sub === 'today' || sub === 'hariini') {
            const rec = prayer.groupSettings(group, false);
            const cityId = rec?.cityId || cfg.defaultCityId;
            try {
                const schedule = await prayer.getSchedule(cityId);
                return await reply(prayer.formatSchedule(schedule));
            } catch (err) { return await reply(`❌ Gagal mengambil jadwal sholat: ${err.message}`); }
        }

        if (sub === 'test' || sub === 'tes') {
            const wanted = String(args[1] || 'dzuhur').toLowerCase();
            const key = PRAYER_ALIAS[wanted] || 'dzuhur';
            if (!prayer.PRAYERS.some((p) => p.key === key)) {
                return await reply(`❌ Nama sholat tidak valid. Pilih: ${prayer.PRAYERS.map((p) => p.key).join(', ')}`);
            }
            const rec = prayer.groupSettings(group, false);
            const cityId = rec?.cityId || cfg.defaultCityId;
            let schedule;
            try { schedule = await prayer.getSchedule(cityId); }
            catch (err) { return await reply(`❌ Gagal mengambil jadwal sholat: ${err.message}`); }
            try {
                const res = await prayer.sendPrayer(sock, from, group, schedule, key, {
                    audio: rec?.audio !== false,
                    audioIndex: rec?.audioIndex || cfg.audioIndex,
                    quoted: m,
                    test: true
                });
                if (res.audioError) return await reply(`⚠️ Teks terkirim, tetapi audio adzan gagal dikirim: ${res.audioError}`);
                return;
            } catch (err) { return await reply(`❌ Gagal mengirim contoh: ${err.message}`); }
        }

        if (sub === 'sumber' || sub === 'source') return await reply(sources(prefix));

        if (sub && !['status', 'help', 'bantuan'].includes(sub)) return await reply(usage(prefix));

        const body = await buildStatus(group, prefix);
        try {
            return void await sock.sendUniversalButton(from, {
                title: '🕌 AUTO JADWAL SHOLAT',
                body,
                footer
            }, [
                button.quick('🟢 Aktifkan', `${prefix}autojadwalsholat on`),
                button.quick('🔴 Matikan', `${prefix}autojadwalsholat off`),
                button.quick('🧪 Test', `${prefix}autojadwalsholat test`)
            ], m);
        } catch {
            return await reply(body);
        }
    },
    _usage: usage,
    _sources: sources,
    _buildStatus: buildStatus
};
