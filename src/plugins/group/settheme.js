/**
 * SET THEME GRUP — ubah identitas visual grup dengan preset.
 *
 *   .settheme                     panel + daftar tema
 *   .settheme <id>                terapkan tema (nama, deskripsi, banner)
 *   .settheme preview [id]        lihat banner tanpa mengubah grup
 *   .settheme photo               reply gambar → jadikan foto grup
 *   .settheme name <teks>         ubah nama grup
 *   .settheme desc <teks>         ubah deskripsi grup
 *   .settheme reset               kembalikan nama/deskripsi/foto sebelum tema
 */
const fs = require('fs');
const path = require('path');
const wa = require('../../lib/wa/waWrapper');
const { getTheme, listThemes, descriptionOf, renderBanner } = require('../../lib/data/groupTheme');

const BACKUP_DIR = path.join(process.cwd(), 'database', 'theme-backup');
const backupFile = (jid) => path.join(BACKUP_DIR, `${String(jid).replace(/[^0-9]/g, '')}.jpg`);

async function backupPhoto(sock, jid) {
    const file = backupFile(jid);
    if (fs.existsSync(file)) return file;
    try {
        const url = await sock.profilePictureUrl(jid, 'image');
        if (!url) return null;
        const buffer = await wa.resolveMedia(url);
        fs.mkdirSync(BACKUP_DIR, { recursive: true });
        fs.writeFileSync(file, buffer);
        return file;
    } catch { return null; }
}

async function restorePhoto(sock, jid) {
    const file = backupFile(jid);
    if (fs.existsSync(file)) {
        try {
            await sock.updateProfilePicture(jid, fs.readFileSync(file));
        } catch {
            return false;
        }
        try { fs.unlinkSync(file); } catch {}
        return true;
    }
    try {
        if (typeof sock.deleteProfilePicture === 'function') {
            await sock.deleteProfilePicture(jid);
            return true;
        }
    } catch {}
    return false;
}

function panelText(prefix, group, meta) {
    const active = group?.settings?.theme?.id;
    const lines = [
        `*🎨 TEMA GRUP*`,
        `Grup : *${meta?.subject || group?.name || '-'}*`,
        `Tema : ${active ? `*${getTheme(active)?.label || active}*` : 'belum diatur'}`,
        '',
        `*PILIHAN TEMA*`,
        ...listThemes().map((t) => `• *${t.id}* — ${t.label}`),
        '',
        `*CARA PAKAI*`,
        `${prefix}settheme <id> — terapkan`,
        `${prefix}settheme preview <id> — lihat banner`,
        `${prefix}settheme photo — reply gambar untuk foto grup`,
        `${prefix}settheme name <teks> / desc <teks>`,
        `${prefix}settheme reset — kembalikan sebelumnya`
    ];
    return lines.join('\n');
}

module.exports = {
    name: 'Set Theme Grup',
    command: ['settheme', 'grouptheme', 'temagrup', 'setgrouptheme'],
    category: 'group',
    description: 'Atur tema visual grup: nama, deskripsi, dan banner foto grup',
    usage: '.settheme list • .settheme <id> • .settheme preview <id> • .settheme reset',
    group: true,
    admin: true,
    botAdmin: true,
    limit: 0,

    async execute(sock, m, ctx) {
        const { args, from, prefix, group, groupMetadata, db, reply, quoted } = ctx;
        const meta = groupMetadata || (await sock.groupMetadata(from));
        const sub = String(args[0] || '').toLowerCase();
        const rest = args.slice(1).join(' ').trim();

        if (!sub || ['list', 'help', 'bantuan', '?', 'panduan'].includes(sub)) {
            return await reply(panelText(prefix, group, meta));
        }

        /* ── preview banner ── */
        if (sub === 'preview' || sub === 'lihat') {
            const id = String(args[1] || group.settings?.theme?.id || 'aurora').toLowerCase();
            const theme = getTheme(id);
            if (!theme) return await reply(`Tema *${id}* tidak dikenal.\nPilihan: ${listThemes().map((t) => t.id).join(', ')}`);
            try {
                const banner = renderBanner({ name: meta?.subject || group?.name || 'Grup', themeId: theme.id, memberCount: meta?.participants?.length || meta?.size || 0 });
                return await sock.sendMessage(from, { image: banner, caption: `🎨 Preview tema *${theme.label}*\nTerapkan: *${prefix}settheme ${theme.id}*` }, { quoted: m });
            } catch (err) {
                return await reply(`❌ Gagal membuat banner: ${err.message}`);
            }
        }

        /* ── foto grup custom ── */
        if (['photo', 'foto', 'icon', 'banner'].includes(sub)) {
            const source = quoted || m.quoted;
            if (!source?.message && !source?.imageMessage) return await reply(`Reply sebuah gambar dengan *${prefix}settheme photo* untuk menjadikannya foto grup.`);
            try {
                const buffer = await wa.downloadMedia(source);
                await backupPhoto(sock, from);
                await sock.updateProfilePicture(from, buffer);
                group.settings.theme = { id: 'custom', at: Date.now() };
                db.markDirty();
                return await reply('✅ Foto grup diperbarui.');
            } catch (err) {
                return await reply(`❌ Gagal mengubah foto grup: ${err.message}`);
            }
        }

        /* ── nama / deskripsi manual ── */
        if (['name', 'nama', 'subject'].includes(sub) || ['desc', 'deskripsi', 'description'].includes(sub)) {
            if (!rest) return await reply(`Format: *${prefix}settheme ${sub} <teks>*`);
            try {
                if (['name', 'nama', 'subject'].includes(sub)) {
                    await sock.groupUpdateSubject(from, rest.slice(0, 100));
                    return await reply(`✅ Nama grup diubah menjadi:\n*${rest.slice(0, 100)}*`);
                }
                await sock.groupUpdateDescription(from, rest);
                return await reply('✅ Deskripsi grup diperbarui.');
            } catch (err) {
                return await reply(`❌ Gagal mengubah grup: ${err.message}`);
            }
        }

        /* ── reset ── */
        if (['reset', 'off', 'hapus', 'default'].includes(sub)) {
            const prev = group.settings?.themePrev;
            if (!prev) return await reply('Belum ada tema yang diterapkan.');
            const done = [];
            try {
                if (prev.subject) { await sock.groupUpdateSubject(from, prev.subject.slice(0, 100)); done.push('nama'); }
                if (prev.description !== undefined) { await sock.groupUpdateDescription(from, prev.description); done.push('deskripsi'); }
            } catch (err) {
                return await reply(`❌ Gagal mengembalikan nama/deskripsi: ${err.message}`);
            }
            const photo = await restorePhoto(sock, from);
            if (photo) done.push('foto');
            delete group.settings.theme;
            delete group.settings.themeBase;
            delete group.settings.themePrev;
            db.markDirty();
            return await reply(`✅ Tema direset. Dipulihkan: ${done.join(', ') || 'tidak ada'}.`);
        }

        /* ── terapkan preset ── */
        const theme = getTheme(sub);
        if (!theme) {
            return await reply(`Tema *${sub}* tidak dikenal.\nPilihan: ${listThemes().map((t) => `*${t.id}*`).join(', ')}\nLihat panel: *${prefix}settheme*`);
        }

        const prev = group.settings?.themePrev;
        const originalSubject = prev?.subject || meta?.subject || group?.name || 'Grup';
        if (!prev) {
            group.settings.themePrev = {
                subject: meta?.subject || group?.name || '',
                description: meta?.desc !== undefined ? meta.desc : (group.description || '')
            };
        }
        group.settings.themeBase = originalSubject;

        const newSubject = `${originalSubject}${theme.suffix || ''}`.slice(0, 100);
        const newDescription = descriptionOf(theme, originalSubject);
        const done = [], failed = [];

        await backupPhoto(sock, from);

        try { await sock.groupUpdateSubject(from, newSubject); done.push('nama'); }
        catch (err) { failed.push(`nama (${err.message})`); }

        try { await sock.groupUpdateDescription(from, newDescription); done.push('deskripsi'); }
        catch (err) { failed.push(`deskripsi (${err.message})`); }

        try {
            const banner = renderBanner({ name: originalSubject, themeId: theme.id, memberCount: meta?.participants?.length || meta?.size || 0 });
            await sock.updateProfilePicture(from, banner);
            done.push('foto');
        } catch (err) {
            failed.push(`foto (${err.message})`);
        }

        group.settings.theme = { id: theme.id, at: Date.now() };
        db.markDirty();

        return await reply([
            `🎨 *TEMA ${theme.label.toUpperCase()} DITERAPKAN*`,
            `Berhasil: ${done.join(', ') || '-'}`,
            failed.length ? `Gagal: ${failed.join(', ')}` : '',
            '',
            `Kembalikan: *${prefix}settheme reset*`
        ].filter(Boolean).join('\n'));
    }
};
