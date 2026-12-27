/**
 * Plugin: Upload to URL (tourl)
 * Fungsi: Mengunggah media (Gambar, Video, Stiker, Dokumen, Audio) ke lunara.softbotz.my.id
 */
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const os = require('os');
const FormData = require('form-data');
const { mediaInfo, isDownloadableMedia, isViewOnce, downloadMedia } = require('../../lib/wa/viewOnce');
const { button } = require('../../lib/wa/rich');
const messageStore = require('../../lib/core/messageStore');
const { logError } = require('../../lib/core/logger');

module.exports = {
    name: 'To URL',
    command: ['tourl', 'upload'],
    category: 'tools',
    description: 'Mengunggah file/media ke server dan menghasilkan URL',
    usage: 'Balas (reply) media dengan caption .tourl',
    
    async execute(sock, m, { command, prefix, quoted, reply, from }) {
        // Tentukan pesan mana yang mengandung media (pesan yang di-reply atau pesan itu sendiri)
        const isQuoted = !!quoted;
        const quotedSource = quoted || m.quoted;
        let source = mediaInfo(m?.message).field ? m : quotedSource;

        // Quoted view-once dari WhatsApp sering kehilangan directPath/mediaKey
        // (di-redact). Ambil versi asli dari cache berdasarkan stanza id.
        if (source && !isDownloadableMedia(source) && isViewOnce(source.message || source)) {
            const id = quoted?.id || m?.quoted?.key?.id || m?.quoted?.id;
            const saved = id ? messageStore.get(id) : null;
            if (saved && isDownloadableMedia(saved)) source = saved;
        }

        const info = source ? mediaInfo(source.message || source) : null;
        if (!info?.field) {
            if (!isQuoted) {
                return reply(`❌ Reply media (Gambar/Video/Dokumen/Audio) dengan perintah *${prefix}${command}*`);
            }
            return reply(`❌ Tipe pesan tidak didukung! Reply Gambar, Video, Dokumen, Audio, atau Stiker dengan perintah *${prefix}${command}*`);
        }
        if (!isDownloadableMedia(source)) {
            const quotedId = quoted?.id || m?.quoted?.key?.id || m?.quoted?.id;
            if (isViewOnce(source.message || source) && messageStore.isUnavailable(quotedId)) {
                await reply('⏳ *Menunggu media view-once dari WhatsApp...*');
                const recovered = await messageStore.waitForViewOnce(quotedId, 15000);
                if (recovered && isDownloadableMedia(recovered)) source = recovered;
            }
            if (!isDownloadableMedia(source)) {
                return reply(`❌ Media tidak bisa diunduh (WhatsApp tidak menyertakan kunci media pada pesan yang di-reply).\nKirim ulang media dengan caption *${prefix}${command}* atau minta pengirim mengirim ulang.`);
            }
        }

        await reply('⏳ Sedang mengunduh dan mengunggah file... Mohon tunggu.');

        let tmpFile = '';

        try {
            // 1. Unduh media (view-once / wrapper lain ikut di-unwrap)
            const media = await downloadMedia(source);
            const buffer = media.buffer;
            const mediaMessage = media.media || {};

            // 2. Ekstrak ekstensi dari mimetype (misal: image/jpeg -> jpeg)
            const mime = mediaMessage.mimetype || '';
            let ext = 'bin';
            if (mime) {
                ext = mime.split('/')[1].split(';')[0];
                if (ext === 'vnd.openxmlformats-officedocument.wordprocessingml.document') ext = 'docx';
                if (ext === 'vnd.openxmlformats-officedocument.spreadsheetml.sheet') ext = 'xlsx';
            }

            // Nama file dari metadata tidak boleh mengandung path (bisa keluar dari tmpdir)
            const rawName = path.basename(String(mediaMessage.fileName || `media_${Date.now()}.${ext}`));
            const fileName = rawName.replace(/[^\w.\-]+/g, '_').slice(0, 80) || `media_${Date.now()}.${ext}`;
            tmpFile = path.join(os.tmpdir(), `${Date.now()}_${fileName}`);

            // 3. Simpan sementara ke memori lokal VPS
            fs.writeFileSync(tmpFile, buffer);

            // 4. Proses Upload via API Lunara
            const form = new FormData();
            form.append("file", fs.createReadStream(tmpFile), { filename: fileName });
            form.append("filename", fileName);

            const { data } = await axios.post(
                "https://lunara.softbotz.my.id/upload",
                form,
                {
                    headers: form.getHeaders(),
                    maxBodyLength: Infinity,
                    timeout: 300000, // 5 Menit timeout (aman untuk video/dokumen)
                }
            );

            if (!data || !data.file_url) {
                throw new Error('Server mengembalikan respons kosong atau struktur URL tidak valid.');
            }

            // 5. Hitung ukuran file untuk ditampilkan
            const fileSizeMB = (buffer.length / 1024 / 1024).toFixed(2);

            // 6. Kirim hasil
            let caption = `✅ *UPLOAD BERHASIL*\n\n`;
            caption += `📁 *Nama File:* ${fileName}\n`;
            caption += `📊 *Ukuran:* ${fileSizeMB} MB\n`;
            caption += `🔗 *Link URL:*\n${data.file_url}\n\n`;
            caption += `_Link ini sekarang bisa diakses secara publik._`;

            const url = String(data.file_url);
            const jid = from || m.chat || m.key?.remoteJid;
            if (jid && typeof sock.sendUniversalButton === 'function') {
                try {
                    // cta_url ditaruh pertama (urutan yang dipakai contoh resmi zapo/WA),
                    // dan di chat pribadi pakai node <bot biz_bot="1"/> supaya tombol
                    // benar-benar aktif di perangkat PENERIMA, bukan cuma di pengirim.
                    await sock.sendUniversalButton(jid, {
                        title: 'Upload Berhasil',
                        body: caption,
                        footer: 'Pakai tombol untuk salin link',
                        botNode: true,
                    }, [button.url('Buka Link', url), button.copy('Salin Link', url)], m);
                    return;
                } catch (err) {
                    logError('TOURL:BUTTON', err);   // tetap kirim teks di bawah
                }
            }
            await reply(caption);

        } catch (err) {
            const errorMsg = err.response?.data?.message || err.message || 'Unknown error';
            await reply(`❌ *GAGAL MENGUNGGAH*\n\nAlasan: ${errorMsg}\n\n_Pastikan file tidak terlalu besar dan server API sedang online._`);
        } finally {
            // 7. Bersihkan file sampah (wajib agar disk VPS tidak penuh)
            if (tmpFile && fs.existsSync(tmpFile)) {
                fs.unlinkSync(tmpFile);
            }
        }
    }
};
