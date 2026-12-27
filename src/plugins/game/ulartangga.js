/**
 * Plugin: Ular Tangga
 * Mengirim game Ular Tangga interaktif (2–4 pemain lokal, dadu, ular & tangga)
 * ke WebView WhatsApp lewat richHtml. HTML/CSS/JS lengkap ada di ulartangga.html
 * (self-contained: tanpa aset eksternal, suara pakai WebAudio).
 */
const fs = require('node:fs');
const path = require('node:path');
const rich = require('../../lib/wa/rich');

const HTML_PATH = path.join(__dirname, 'ulartangga.html');
const loadHtml = () => fs.readFileSync(HTML_PATH, 'utf8');

module.exports = {
    name: 'Ular Tangga',
    command: ['ular', 'ulartangga', 'ut', 'snakeladder'],
    category: 'game',
    description: 'Main Ular Tangga interaktif di WebView WhatsApp (richHtml)',
    usage: '.ular',

    async execute(sock, m, { from, reply }) {
        try {
            const html = loadHtml(); // dibaca tiap eksekusi supaya edit HTML langsung aktif
            if (typeof sock.richHtml === 'function') {
                await sock.richHtml(from, html, {
                    disclaimer: 'Ular Tangga · IsseiMD'
                }, m);
            } else {
                await rich.sendHtml(sock, from, html, {
                    disclaimer: 'Ular Tangga · IsseiMD'
                }, m);
            }
        } catch (err) {
            // Format richHtml adalah internal WA: bisa gagal di versi/klien tertentu.
            // Jatuh ke rich response, lalu ke teks biasa.
            try {
                await rich.send(sock, from, [
                    rich.text('🎲 *ULAR TANGGA*\nrichHtml belum didukung versi WhatsApp ini. Berikut ringkasannya:'),
                    rich.table([
                        ['Ikon', 'Arti'],
                        ['🪜', 'Tangga: naik (1→38, 28→84, 80→100)'],
                        ['🐍', 'Ular: turun (98→78, 87→24, 62→19)'],
                        ['🎯', 'Harus mendarat pas di 100'],
                        ['🏆', 'Pertama sampai 100 menang']
                    ], { title: 'Cara Main' }),
                    rich.text('2–4 pemain bergiliran melempar dadu dari kotak 1 menuju 100. Mainkan di WA versi terbaru untuk membuka game interaktifnya.')
                ], { quoted: m });
            } catch {
                await reply('🎲 *ULAR TANGGA*\nrichHtml tidak tersedia di klien ini. Coba lagi di WhatsApp versi terbaru.');
            }
        }
    }
};
