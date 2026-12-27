/**
 * Plugin: Super Pixel Bros
 * Mengirim game platformer bergaya Mario ke WebView WhatsApp lewat richHtml.
 * HTML/CSS/JS lengkap ada di mario.html (self-contained, tanpa aset eksternal).
 */
const fs = require('node:fs');
const path = require('node:path');
const rich = require('../../lib/wa/rich');

const HTML_PATH = path.join(__dirname, 'mario.html');
const loadHtml = () => fs.readFileSync(HTML_PATH, 'utf8');

module.exports = {
    name: 'Super Mario Bros',
    command: ['mario', 'mariobros', 'supermario', 'pixelbros'],
    category: 'game',
    description: 'Mainkan game platformer ala Mario langsung di WebView WhatsApp (richHtml)',
    usage: '.mario',

    async execute(sock, m, { from, reply }) {
        try {
            const html = loadHtml(); // dibaca tiap eksekusi supaya edit HTML langsung aktif
            // Pakai helper sock.richHtml kalau tersedia, jika tidak pakai API modul rich langsung.
            if (typeof sock.richHtml === 'function') {
                await sock.richHtml(from, html, {
                    disclaimer: 'Super Pixel Bros · IsseiMD'
                }, m);
            } else {
                await rich.sendHtml(sock, from, html, {
                    disclaimer: 'Super Pixel Bros · IsseiMD'
                }, m);
            }
        } catch (err) {
            // Format richHtml adalah internal WA: bisa gagal di versi/klien tertentu.
            // Jatuh ke rich response, lalu ke teks biasa.
            try {
                await rich.send(sock, from, [
                    rich.text('🎮 *Super Pixel Bros*\nrichHtml belum didukung versi WhatsApp ini. Berikut panduan singkatnya:'),
                    rich.table([
                        ['Kontrol', 'Fungsi'],
                        ['◀ ▶ / A D', 'Jalan'],
                        ['▲ / Spasi / W', 'Lompat'],
                        ['● / J / K', 'Tembak api'],
                        ['Ketuk layar', 'Mulai / lompat']
                    ], { title: 'Cara Main' }),
                    rich.text('Injak musuh, kumpulkan koin, pecahkan blok `?`, dan capai bendera di akhir dunia.')
                ], { quoted: m });
            } catch {
                await reply('🎮 *Super Pixel Bros*\nrichHtml tidak tersedia di klien ini. Coba lagi nanti atau buka WA versi terbaru.');
            }
        }
    }
};
