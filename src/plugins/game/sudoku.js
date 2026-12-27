/**
 * Plugin: Sudoku
 * Mengirim game Sudoku interaktif ke WebView WhatsApp lewat richHtml.
 * HTML/CSS/JS lengkap ada di sudoku.html (self-contained: generator puzzle
 * unik, solver, catatan pensil, hint, undo, timer, 4 tingkat kesulitan).
 */
const fs = require('node:fs');
const path = require('node:path');
const rich = require('../../lib/wa/rich');

const HTML_PATH = path.join(__dirname, 'sudoku.html');
const loadHtml = () => fs.readFileSync(HTML_PATH, 'utf8');

module.exports = {
    name: 'Sudoku',
    command: ['sudoku', 'sdk'],
    category: 'game',
    description: 'Main Sudoku interaktif di WebView WhatsApp (richHtml)',
    usage: '.sudoku',

    async execute(sock, m, { from, reply }) {
        try {
            const html = loadHtml(); // dibaca tiap eksekusi supaya edit HTML langsung aktif
            if (typeof sock.richHtml === 'function') {
                await sock.richHtml(from, html, {
                    disclaimer: 'Sudoku · IsseiMD'
                }, m);
            } else {
                await rich.sendHtml(sock, from, html, {
                    disclaimer: 'Sudoku · IsseiMD'
                }, m);
            }
        } catch (err) {
            // Format richHtml adalah internal WA: bisa gagal di versi/klien tertentu.
            // Jatuh ke rich response, lalu ke teks biasa.
            try {
                await rich.send(sock, from, [
                    rich.text('🔢 *SUDOKU*\nrichHtml belum didukung versi WhatsApp ini. Berikut aturannya:'),
                    rich.table([
                        ['Aturan', 'Isi'],
                        ['Baris', '1–9 tanpa duplikat'],
                        ['Kolom', '1–9 tanpa duplikat'],
                        ['Kotak 3×3', '1–9 tanpa duplikat']
                    ], { title: 'Cara Main' }),
                    rich.text('Setiap puzzle punya satu solusi unik. Mainkan di WA versi terbaru untuk membuka game interaktifnya (catatan pensil, hint, undo, timer).')
                ], { quoted: m });
            } catch {
                await reply('🔢 *SUDOKU*\nrichHtml tidak tersedia di klien ini. Coba lagi di WhatsApp versi terbaru.');
            }
        }
    }
};
