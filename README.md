# IsseiMD

<div align="center">

<img src="assets/issei-art.jpg" alt="IsseiMD" width="420">

**Bot WhatsApp berbasis [zapo-js](https://zapo.to/) + Node.js (CommonJS) dengan arsitektur plugin.**

Roleplay waifu/husbu, AI Gemini, AI UHD Wink, Typography Video, jadibot multi-sesi, premium, QRIS, game, dan panel web.

![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520.9-339933?logo=node.js&logoColor=white)
![zapo-js](https://img.shields.io/badge/zapo--js-1.12.2-25D366?logo=whatsapp&logoColor=white)
![Module](https://img.shields.io/badge/module-CommonJS-f7df1e)
![Version](https://img.shields.io/badge/version-8.11.2-blue)
![Plugins](https://img.shields.io/badge/plugins-135%20file%20%C2%B7%20452%20command-FF5DA2)
![Panel](https://img.shields.io/badge/panel-liquid%20glass-3D8BFF)

</div>

> [!WARNING]
> Gunakan bot ini hanya di akun, grup, dan kontak yang kamu kelola atau yang sudah memberi izin.
> Otomatisasi WhatsApp di luar ketentuan resmi berisiko membuat akun dibatasi atau diblokir.
> Semua risiko ditanggung pengguna yang menjalankan bot.

---

## Channel & Grup Resmi

Bergabung dulu ke channel dan grup resmi IsseiMD untuk bisa memakai bot:

- 📢 **Channel WhatsApp Resmi:** [IsseiMD Channel](https://whatsapp.com/channel/0029VbBS8ys0G0XnmJFRiV2v)
- 👥 **Grup Chat Resmi:** [IsseiMD Community Group](https://chat.whatsapp.com/KWdFVJRekex5eXorrEGGxp?s=cl&p=a&iam=2)

Setelah bergabung, ketik:

```text
.verify
```

User yang belum bergabung ke channel dan grup akan mendapatkan pesan gate. Pengecualian: Owner/Root Owner, Jadibot, grup yang sedang menyewa bot, dan nomor penyewa bot.

---

## Ringkasan

IsseiMD memisahkan **inti bot** (koneksi WhatsApp, sesi, database, antrean pesan) dari **fitur** yang tersimpan sebagai plugin di `src/plugins/<kategori>/`.

```text
WhatsApp (zapo-js) → handler (filter/akses) → plugins (fitur)
                                      ↓
                     lib/ (database, roleplay, jadibot, billing, web)
                                      ↓
                              Panel Web /panel
```

Kondisi saat ini:

- **Versi:** 8.11.2
- **Plugin:** 135 file • 452 command
- **Kategori:** 17
- **Runtime:** Node.js 22.x, PM2 `IsseiMD`
- **Mata uang bot:** Rupiah (Rp)

---

## Highlight Fitur

### Roleplay

- Registrasi wajib gender: `.daftar Nama.Umur.L` atau `.daftar Nama.Umur.P`.
- Laki-laki → **Waifu** (perempuan); Perempuan → **Husbu** (laki-laki).
- Katalog MyAnimeList + AniList: **1.047 waifu** dan **1.591 husbu**.
- Karakter eksklusif: sekali dilamar seseorang, user lain tidak bisa melamar karakter yang sama.
- Non-premium: 1 pasangan. Premium: harem maksimal 10 pasangan per slot.
- `.kencan`: 5 tahap interaktif + gambar suasana Pinterest + chat bebas.
- `.rp` / `.roleplay`: pusat panduan roleplay sesuai gender.
- `.sayang`, `.obrol`, `.tantangan`, `.anniversary`, `.nikah`, `.quest`, `.kenangan`, `.kasihhadiah`.
- `.harem`: dashboard canvas semua pasangan + pilih pasangan utama.
- Level hubungan: Kenalan → Dekat → Pacar → Tunangan → Menikah.
- Mood pasangan: Senang, Tenang, Kangen, Bosan, Ngambek.
- Pernikahan minimal trust 100.
- Misi harian 3/3 → +3 trust, +50 EXP, +Rp500.

### AI & Media

- **Gemini API** untuk `.obrol` dan chat bebas saat kencan, dengan AI memory per pasangan.
- **Wink AI** untuk AI UHD/HD foto & video, Super Resolution, restore, hapus watermark, interpolasi frame, dll.
- **Typography Video** dari 1–10 foto, mode HD 1080p60 atau ringan 720p30.
- **Ping iOS** Light/Dark dan **Runtime** canvas.
- **Profile canvas** dengan foto profil WhatsApp, statistik, pasangan sesuai gender, level, mood, dan caption teks lengkap.
- **Cek SN** `.ceksn` dengan tombol copy.
- **Notifikasi GitHub:** commit baru di repo GitHub dikirim otomatis ke channel WhatsApp dengan daftar file/folder yang berubah.
- **Script GitHub:** tampilkan source code yang dipakai bot ini lewat `.sc` — info repo, struktur utama, daftar file, cari file, dan ambil isi file dari GitHub (untuk semua pengguna).
- **Gate akses:** user wajib bergabung ke channel dan grup resmi sebelum memakai bot; pengecualian owner, jadibot, dan sewa bot.
- **Auto Jadwal Sholat:** jadwal sholat otomatis per grup + audio adzan, dengan sumber Bimas Islam Kemenag via MyQuran dan audio IslamCan.
- **Primbon Jawa:** cek weton, ramalan jodoh, tafsir mimpi, dan arti nama dengan scraping data dari Primbon.com.
- **Brat Sticker:** buat stiker WebP bertema cover BRAT dari teks lewat `.brat` / `.brats`, default latar putih dan warna bisa diatur.
- **Fake Chat WhatsApp:** buat gambar canvas fake chat WA lewat `.fakechat` / `.fakewa` — bubble kiri/kanan, tema gelap/terang, jam otomatis, dan avatar artwork.
- **iPhone Quick Chat (IQC):** buat gambar chat ala iPhone / iMessage lewat `.iqc` / `.quickchat` — Dynamic Island, bubble biru/abu, tema terang/gelap, dan avatar artwork.
- **VS Code Lyric Video:** buat video lirik bergaya VS Code vertikal lewat `.vscode` / `.code` — tema gelap dengan kode JavaScript asli multi-fungsi (`rapikan`, `pecah`, `segmen`, `bagianAwal/Inti/Akhir`, `rangkai`), syntax highlight warna natural (bukan pink blok), effects kata/transisi halus, lirik panjang wrap, kamera vertikal mulus, terminal bertahap, dan final card.
- **SoundCloud Downloader:** cari dan unduh audio SoundCloud lewat `.soundcloud` / `.scsearch` — pencarian via SoundCloud public API, scrape `soundcloud-downloader.net` untuk unduhan, fallback `yt-dlp`, opsi 128/320 kbps dan dokumen MP3.
- **Cari TikTok:** cari video TikTok lewat `.ttsearch` / `.tts` menggunakan TikWM, tampilkan daftar bernomor (judul, author, durasi, views, likes, comment, share), lalu unduh dengan membalas pesan hasil memakai nomor (`1` = video, `1 mp3` = audio).
- **Lyric Canvas:** buat gambar lyric card 1080×1080 lewat `.canvas` / `.lyriccanvas` — lirik otomatis dari judul lagu atau lirik manual, artwork SoundCloud, background blur, glass card, dan waveform dekoratif.
- **Kategori menu SEARCH & CANVAS:** `.scsearch`, `.ytsearch`, `.bing` masuk kategori **SEARCH**; `.canvas`, `.brat`, `.bratvideo`, `.lyricvideo`, `.mograph`, `.vscode`, `.typography`, `.fakechat`, `.iqc` masuk kategori **CANVAS**.
- **Brat Video:** buat video lirik lagu bergaya BRAT dari judul/link YouTube atau audio + lirik manual lewat `.bratvideo`.
- **Lyric Video (Kinetic):** buat video lirik animasi kinetic typography ala referensi lewat `.lyricvideo` — kata muncul satu per satu, font bervariasi, intro album cover, warna aksen custom.
- **Mograph Video:** buat video motion graphics ala TikTok edit lewat `.mograph` — intro glow, kinetic stack 3D, TikTok, Instagram, X, Spotify, WhatsApp, YouTube, Telegram, Discord, Apple Music, SoundCloud, Threads, panel komentar, iMessage, dan outro glitch + follow card dengan artwork bot.

---

## Fix • Update • Upgrade

### Upgrade

- Roleplay waifu/husbu lengkap: registrasi gender, katalog MAL + AniList, exclusivity karakter, harem Premium, kencan 5 tahap, hadiah, album kenangan, pernikahan, misi harian, level hubungan, mood, dan AI memory Gemini.
- Integrasi **Gemini API** sebagai AI chat roleplay dengan fallback lokal.
- Integrasi **Wink AI** dari `Fanzadigital/Wink-AI` dengan perbaikan bug.
- Integrasi **Typography Video** dari `NimzzAI/fitur`.
- Dashboard `.harem`, kartu profil waifu/husbu berbasis canvas, `.profile` canvas, dan `.ceksn`.
- Video playback `playcall`/`playvideo` dirombak: encode 2 tahap, drop frame saat backlog, backpressure, pacing stabil, audio 16 kHz mono, target buffer 120 ms, deteksi keyframe H.264, dukungan rotasi metadata, dan log ringkasan `PLAYCALL`.
- Panel web Aurora, jadibot multi-sesi, premium, KiPay QRIS, dan rich message tetap berjalan di atas arsitektur plugin.

### Update

- Dataset karakter berkembang dari 18.719 karakter (500 anime MAL) menjadi **19.047 karakter**.
- Gender tersedia untuk **1.047 female** dan **1.591 male**.
- Penambahan karakter anime terkenal dari Top 1.000 favorit AniList yang belum tersedia.
- Alias pencarian: `Kirito`, `Artoria Pendragon`, `Tanya Degurechaff`, `Sung Jin-Woo`, `Tsunade Senju`, `Medusa`, dll.
- `.daftar` wajib gender dan `.setgender L/P` untuk akun lama.
- Menambahkan notifikasi commit GitHub ke channel WhatsApp lewat `.github`.
- Menambahkan gate akses wajib join channel dan grup untuk user; pengecualian owner, jadibot, dan sewa bot.
- Menambahkan fitur **Auto Jadwal Sholat** (`.autojadwalsholat`) dengan jadwal Bimas Islam Kemenag via MyQuran dan audio adzan IslamCan.
- Menambahkan fitur **Primbon Jawa** (`.primbon`) untuk weton, ramalan jodoh, tafsir mimpi, dan arti nama dari Primbon.com.
- Menambahkan fitur **Brat Sticker** (`.brat` / `.brats`) untuk membuat stiker WebP teks gaya cover BRAT, default putih dengan warna custom.
- Menambahkan fitur **Fake Chat WhatsApp** (`.fakechat` / `.fakewa`) untuk membuat gambar fake chat WA lewat canvas dengan bubble kiri/kanan, tema gelap/terang, jam otomatis, dan avatar artwork.
- Menambahkan fitur **iPhone Quick Chat (IQC)** (`.iqc` / `.quickchat` / `.iphonechat`) untuk membuat gambar chat ala iPhone/iMessage dengan Dynamic Island, bubble biru/abu, tema terang/gelap, dan avatar artwork.
- Menambahkan fitur **VS Code Lyric Video** (`.vscode` / `.code` / `.codeeditor`) untuk membuat video MP4 vertikal 720×1280 dengan kode JavaScript asli multi-fungsi, syntax highlight natural, lirik panjang wrap, efek kata/transisi halus (sweep, sparks, spotlight, ghost blur), kamera vertikal mulus, terminal diagnostik bertahap, dan card penutup.
- Menambahkan fitur **SoundCloud Downloader** (`.soundcloud` / `.scdl` / `.scmp3`) dengan pencarian `.scsearch` / `.scs`, pemilihan hasil dengan membalas pesan daftar memakai nomor, scrape `soundcloud-downloader.net`, fallback `yt-dlp`, pilihan kualitas 128/320 kbps, dan mode kirim sebagai dokumen MP3.
- Menambahkan fitur **Cari TikTok** (`.ttsearch` / `.tts` / `.tiktoksearch` / `.ttcari`) dengan sumber TikWM `https://tikwm.com/api/feed/search/`, hasil bernomor tanpa URL, cache per pesan 10 menit, serta unduh dengan membalas pesan hasil memakai nomor (`1` video, `1 mp3` audio). Semua fitur TikTok (pencarian, unduhan video/HD/carousel/MP3, profil) digabung dalam `src/plugins/downloader/tiktok.js`.
- Menambahkan fitur **Lyric Canvas** (`.canvas` / `.lyriccanvas` / `.lirikcanvas` / `.canvaslirik`) untuk membuat gambar lyric card 1080×1080 dari judul lagu atau lirik manual.
- Menambahkan fitur **Script GitHub** (`.sc`) untuk menampilkan source code yang dipakai bot: info repo, struktur utama, daftar file, pencarian file, dan mengambil file dari repository GitHub ini; tersedia untuk semua pengguna.
- Command `.sc` pada plugin SoundCloud dihapus dan diganti menjadi fitur Script GitHub; alias SoundCloud sekarang `.soundcloud`, `.scdl`, `.scmp3`.
- Menambahkan kategori menu **SEARCH** dan **CANVAS**; plugin pencarian dipindahkan ke SEARCH dan plugin media/canvas (Brat, Brat Video, Lyric Video, Mograph, VS Code, Typography, Fake Chat, IQC, Lyric Canvas) dikelompokkan ke CANVAS.
- Menambahkan fitur **Brat Video** (`.bratvideo`) untuk membuat video lirik lagu bergaya BRAT dengan audio dari YouTube atau audio yang dikirim pengguna.
- Menambahkan fitur **Lyric Video (Kinetic)** (`.lyricvideo`) untuk membuat video lirik animasi kinetic typography dengan album cover intro, kata per kata, dan warna aksen custom.
- Menambahkan fitur **Mograph Video** (`.mograph`) untuk membuat video motion graphics ala TikTok edit dengan scene intro, kinetic stack, TikTok, IG, X, chat, Spotify, WhatsApp, YouTube, Telegram, Discord, Apple Music, SoundCloud, Threads, komentar, dan outro.
- Menu `.rp` / `.roleplay` ditambahkan agar semua command roleplay mudah ditemukan.
- Semua perintah roleplay mendukung pemilihan pasangan harem dengan nomor/nama/ID.
- Katalog default tetap menampilkan semua karakter; filter terkenal opsional lewat `.waifulist terkenal` dan `.husbulist terkenal`.
- Mata uang diseragamkan ke **Rupiah (Rp)** di profil, menu, roleplay, dan game.
- Panel web di-redesign total dengan sistem desain baru `v2-core.css`, `v2-site.css`, dan `v2-panel.css`: tipografi Plus Jakarta Sans, tampilan editorial terang/gelap, ikon SVG outline, landing/docs/status/offline baru, serta panel yang responsif dan ringan di mobile.
- `npm run check` sekarang memeriksa semua file `.js` dan `.mjs` di `src/` dan `scripts/`.
- README dirombak mengikuti kondisi terbaru.

### Fix

- **Cache error:** memperbaiki banjir error `HANDLER ✖ Cache max keys amount exceeded` dari NodeCache dengan `TtlCache` berbatas di `src/lib/core/jid.js`.
- **Jadibot auto-restore:** hanya jadibot berstatus `open` (ON) yang dinyalakan ulang setelah restart; status `closed`, `failed`, `expired`, dan `connecting` tidak dipulihkan otomatis.
- **Streaming media:** optimasi streaming unduhan dan penulisan file.
- **Profil:** caption teks lengkap kembali dikirim di bawah canvas, foto profil WhatsApp dipakai dengan fallback inisial, label “Saldo Koin” diganti “Saldo Rupiah”, dan pasangan ditampilkan sesuai gender saja.
- **Kartu waifu/husbu:** foto karakter berubah menjadi profile card canvas + watermark `© IsseiMD`, badge `UTAMA`, `MENIKAH`, level, mood, dan caption teks lengkap.
- **Wink AI:** memperbaiki bug `minted.gid`, parsing `--params`, timeout jaringan, lokasi cache GID, deteksi MIME, cleanup temp, guard per-user, dan fallback kirim dokumen.
- **Typography:** memperbaiki pemetaan foto ke seluruh scene kartu, mode multi-foto 1–10 foto, dan race condition album (`albumMessage`) saat beberapa foto dikirim sekaligus.
- **Album message:** placeholder `albumMessage` tidak lagi diproses sebagai pesan biasa; foto-foto album tetap masuk ke sesi Typography.
- **Notifikasi GitHub:** interval default diturunkan menjadi 15 detik (mode near-realtime), mendukung `.github realtime` / `.github interval <detik>`, serta menampilkan folder terdampak dan daftar file yang berubah beserta status dan jumlah baris.
- **Branding web:** logo, favicon, halaman login, landing, dan footer panel diperbarui menjadi IsseiMD.
- **Ping/Runtime:** dibangun ulang dengan desain iOS Light/Dark.
- **Roleplay claim:** user lain tidak bisa melamar karakter yang sudah dimiliki; user yang sama juga tidak bisa melamar karakter yang sama dua kali.

### Urutan Pengembangan

| Tahap | Hasil |
| --- | --- |
| 1 | Fondasi IsseiMD v8.11.1: plugin, jadibot, premium, KiPay, panel web, rich message, game, group tools |
| 2 | Perbaikan playback video, streaming media, dan `.menu` |
| 3 | Roleplay dasar: dataset MAL, katalog waifu/husbu, exclusivity karakter |
| 4 | Kencan 5 tahap, album, hadiah, gambar Pinterest, kartu waifu canvas |
| 5 | Registrasi gender, roleplay sesuai gender, harem Premium, migrasi data lama |
| 6 | Profil canvas, `.harem`, `.ceksn`, pernikahan trust 100, penambahan karakter terkenal |
| 7 | `.sayang`, `.obrol`, `.tantangan`, `.anniversary`, `.quest`, level, mood, Gemini + AI memory |
| 8 | Ping iOS, Wink AI, Typography multi-foto, config baru |
| 9 | Fix cache, fix jadibot restore, `npm run check` `.mjs`, README baru |

---

## Persyaratan

| Kebutuhan | Keterangan |
| --- | --- |
| **Node.js** | Minimal **20.9** sesuai `package.json`; disarankan **Node.js 22+** karena panel web memakai `node:sqlite`. |
| **npm** | Disertakan bersama Node.js. |
| **ffmpeg** | Wajib untuk Typography, stiker audio, dan pengolahan video/audio. Ubuntu/Debian: `sudo apt install ffmpeg` |
| **Akun WhatsApp** | Nomor untuk bot, disarankan nomor khusus. |
| **@napi-rs/canvas** | Dependency utama untuk kartu gambar. |
| **sharp** | Opsional, untuk stiker/konversi gambar. |
| **Jaringan** | Akses WhatsApp, MyAnimeList/Pinterest, Gemini API, dan Wink/Meitu sesuai fitur yang dipakai. |

---

## Instalasi

```bash
git clone <url-repositori-kamu> IsseiMD
cd IsseiMD
npm ci
```

Jika tidak ada `package-lock.json`, gunakan `npm install`.

Sebelum menjalankan:

1. Ubah `ownerNumber` di `src/config.js` (atau `config.js`) ke nomor WhatsApp kamu, format `628xxxxxxxxxx`.
2. Tentukan `selfMode`:
   - `true` → hanya owner yang dilayani.
   - `false` → melayani publik sesuai aturan plugin.
3. Isi kredensial lewat `.env`, jangan menaruh API key di source code.

---

## Konfigurasi

`config.js` adalah shim ke `src/config.js`. Nilai yang belum ada akan diisi dari `src/lib/core/configDefaults.js` tanpa menimpa nilai yang sudah kamu set.

### `.env`

Contoh isi `.env`:

```env
# Wajib untuk AI Gemini (opsional; tanpa key pakai fallback lokal)
GEMINI_API_KEY=API_KEY_GEMINI_KAMU
GEMINI_MODEL=gemini-3.5-flash-lite

# Alternatif nama env Gemini:
# GOOGLE_API_KEY=
# GOOGLE_GENAI_API_KEY=

# Opsional
OWNER_NUMBER=6288989721627
PAIRING_NUMBER=6285829304548
KIPAY_API_KEY=
WEB_PANEL_URL=https://panel.manzxy.biz.id

# Opsional Wink
WINK_TOKEN=
WINK_GID_CACHE=./database/.wink_gid

# Opsional Typography
TYPOGRAPHY_CACHE_DIR=./database/.typography-cache

# Opsional GitHub Channel Notify
GITHUB_TOKEN=
GITHUB_REPO=
GITHUB_BRANCH=main
GITHUB_INTERVAL_SEC=15
```

API key Gemini gratis: <https://aistudio.google.com/apikey>

`src/config.js` memuat `.env` otomatis saat bot start. Restart bot setelah mengubah `.env`.

### Pengaturan utama

| Kunci | Keterangan |
| --- | --- |
| `botName`, `ownerName`, `ownerNumber` | Identitas bot dan daftar root owner. |
| `selfMode` | `true` hanya owner, `false` publik. |
| `usePairingCode`, `pairingNumber` | Metode login dan nomor pairing. |
| `prefix`, `prefixes`, `multiPrefix` | Awalan command. |
| `sessionName` | Nama sesi utama di `session_zapo/<sessionName>.sqlite`. |
| `limit.daily` | Limit harian user biasa. |
| `premium.price` | Harga premium harian/jam. |
| `jadibot` | Batas, harga, dan paket jadibot. |
| `kipay.api_key` | API key KiPay untuk tagihan QRIS. |
| `replyStyle` | `forward`, `ad`, atau `plain`. |
| `database.path`, `database.autoBackup` | Lokasi `db.json` dan backup otomatis. |
| `port`, `enableKeepAliveServer` | HTTP keep-alive / panel web. |
| `webPanelUrl` | Alamat publik panel web. |
| `bratVideo` | Konfigurasi BRAT Video: `maxDurationSec` (default 600), `maxAudioBytes` (default 25 MB), `size` (720), `fps` (30). |

### Pengaturan roleplay

Default ada di `src/lib/core/configDefaults.js`:

```js
roleplay: {
    enabled: true,
    minAge: 17,
    minLevel: 10,
    dateCooldownMs: 60 * 60 * 1000,
    maxTrust: 500,
    haremMax: 10,
    marriageTrust: 100,
    anniversaryReminder: true,
    aiTimeoutMs: 20000,
    aiMemoryMessages: 16
}
```

### Pengaturan Wink & Typography

```js
wink: {
    pollMs: 3000,
    timeoutMs: 600000,
    retries: 8,
    allowJadibot: true
},
typography: {
    maxPhotos: 10,
    maxPhotoBytes: 20 * 1024 * 1024
},
githubNotify: {
    enabled: false,
    repo: '',
    branch: 'main',
    intervalSec: 15
},
accessGate: {
    enabled: true,
    requireChannel: true,
    requireGroup: true,
    channelInvite: '0029VbBS8ys0G0XnmJFRiV2v',
    channelUrl: 'https://whatsapp.com/channel/0029VbBS8ys0G0XnmJFRiV2v',
    groupInvite: 'KWdFVJRekex5eXorrEGGxp',
    groupUrl: 'https://chat.whatsapp.com/KWdFVJRekex5eXorrEGGxp?s=cl&p=a&iam=2',
    exemptRent: true,
    exemptJadibot: true,
    notifyCooldownSec: 30,
    verifyCommands: ['verify', 'cekjoin', 'cekgate', 'cekakses']
},
primbon: {
    timeoutMs: 20000,
    cacheMinutes: 10
},
autoJadwalSholat: {
    enabled: true,
    defaultCityId: '1301',
    defaultCityName: 'KOTA JAKARTA',
    cityApi: 'https://api.myquran.com/v2/sholat/kota/semua',
    scheduleApi: 'https://api.myquran.com/v2/sholat/jadwal/{cityId}/{year}/{month}/{day}',
    audioUrlTemplate: 'https://islamcan.com/audio/adhan/azan{index}.mp3',
    audioEnabled: true,
    audioIndex: 1,
    sendWindowMin: 5,
    tickSec: 20,
    cacheMinutes: 360,
    timeoutMs: 20000
}
```

---

## Menjalankan Bot

```bash
npm start         # jalankan bot utama
npm run login     # paksa pilih mode login
npm run pairing   # pairing code
npm run qr        # login QR
```

Atau lewat PM2:

```bash
pm2 start ecosystem.config.js
pm2 save
pm2 logs IsseiMD
```

Catatan:

- **Satu sesi WhatsApp hanya boleh dipakai satu proses.** File sesi dikunci dengan `.sqlite.lock`.
- Sesi utama: `session_zapo/session.sqlite`; jadibot: `session_zapo/jadibot_<nomor>.sqlite`.
- Saat restart, hanya jadibot berstatus `open` yang dipulihkan otomatis.
- `scripts/dev.js` adalah supervisor yang restart saat source berubah.
- Setelah mengubah `.env`, `config.js`, atau `node_modules`: `pm2 restart IsseiMD --update-env`.

---

## Gate Akses Wajib

Semua user wajib bergabung ke **Channel WhatsApp** dan **Grup WhatsApp** sebelum bisa memakai bot.

- 📢 Channel WhatsApp Resmi: <https://whatsapp.com/channel/0029VbBS8ys0G0XnmJFRiV2v>
- 👥 Grup Chat Resmi: <https://chat.whatsapp.com/KWdFVJRekex5eXorrEGGxp?s=cl&p=a&iam=2>

**Cara verifikasi:**

1. Tap kedua link dan bergabung.
2. Ketik `.verify` / `.cekjoin` / `.cekgate` / `.cekakses`.
3. Jika keanggotaan channel belum terdeteksi otomatis, forward 1 pesan dari channel ke bot.

**Yang dikecualikan:**

- Root Owner / Owner
- Jadibot (`sock.isJadibot`)
- Grup yang sedang menyewa bot (`group.rent.active`)
- User yang sedang menyewa bot (nomor penyewa di data sewa)

**Catatan teknis:**

- Keanggotaan grup dicek langsung dari `groupMetadata` grup resmi.
- Keanggotaan channel dicoba lewat daftar follower; jika WhatsApp tidak mengizinkan daftar follower untuk akun biasa, verifikasi channel memakai forward pesan channel.
- Command gate: `src/handler/accessGate.js`
- Plugin verifikasi: `src/plugins/main/verify.js`
- Konfigurasi: `config.accessGate` (`enabled`, `requireChannel`, `requireGroup`, `channelInvite`, `channelUrl`, `groupInvite`, `groupUrl`, `exemptRent`, `exemptJadibot`, `notifyCooldownSec`, `verifyCommands`).

---

## Fitur Roleplay

### Pendaftaran & Gender

```text
.daftar Budi.17.L      → laki-laki
.daftar Siti.17.P      → perempuan
.setgender L
.setgender P
.cekdaftar / .mydata
.ceksn
```

- Nama 2–25 karakter.
- Umur mengikuti `config.register.minAge`–`maxAge`.
- Gender disimpan di `user.gender` (`male`/`female`).
- User laki-laki hanya memakai slot **waifu**; user perempuan hanya **husbu**.
- User lama tanpa gender diminta menjalankan `.setgender L/P`.

### Katalog

| Command | Fungsi |
| --- | --- |
| `.waifulist [halaman]` | Daftar seluruh waifu |
| `.waifulist terkenal [halaman]` | Hanya karakter terkenal (≥5.000 favorit) |
| `.husbulist [halaman]` | Daftar seluruh husbu |
| `.husbulist terkenal [halaman]` | Hanya husbu terkenal |
| `.cariwaifu <nama/anime>` | Cari waifu |
| `.carihusbu <nama/anime>` | Cari husbu |

### Melamar & Harem

```text
.lamarwaifu Mikasa
.lamarwaifu #40881
.lamarhusbu Luffy
```

- Karakter yang sudah dimiliki user lain tidak bisa dilamar lagi.
- User yang sama tidak bisa melamar karakter yang sama dua kali.
- Non-premium: maksimal 1 pasangan per slot.
- Premium: maksimal `config.roleplay.haremMax` (default 10) per slot.
- Owner juga mendapat akses harem.
- `.harem` / `.haremku` → dashboard canvas semua pasangan.
- `.harem utama <nomor|nama>` → memilih pasangan utama yang tampil di profil.

### Melihat & Memutus Pasangan

```text
.waifuku                    → kartu waifu / daftar harem
.waifuku 2                  → kartu pasangan ke-2
.waifuku Mikasa             → pilih lewat nama
.husbuku
.husbuku Luffy
.putuswaifu 1
.putuswaifu all
.putushusbu 1
.putushusbu all
```

Kartu berupa canvas berisi foto karakter, nama, anime, peran, favorit, trust bar, level hubungan, status menikah, kenangan/hadiah, serta watermark `© IsseiMD`. Caption teks lengkap tetap dikirim di bawah gambar.

Jika punya harem, perintah tanpa nomor otomatis memakai **pasangan utama**. Pilih pasangan lain dengan menambahkan `<nomor|nama>`. Lihat semua dengan `.waifuku list` atau `.husbuku list`.

### Interaksi

| Command | Fungsi |
| --- | --- |
| `.kencan [nomor\|nama]` | Kencan interaktif 5 tahap (user laki-laki/waifu; user perempuan otomatis husbu) |
| `.kencani [nomor\|nama]` | Kencan husbu untuk user perempuan |
| `.kencan batal` | Batalkan sesi kencan |
| `.sayang [nomor\|nama]` | Interaksi harian + streak + trust/EXP/Rp |
| `.obrol` | Mulai mode ngobrol bebas |
| `.obrol pesan` | Langsung kirim pesan pertama (pasangan tunggal) |
| `.obrol stop` | Hentikan mode ngobrol |
| `.tantangan [nomor\|nama]` | Mulai skenario tantangan pasangan |
| `.tantangan <1-3>` | Jawab pilihan tantangan |
| `.anniversary [nomor\|nama]` / `.jadian` | Cek/klaim hadiah anniversary |
| `.kasihhadiah <1-3\|nama> [nomor\|nama]` | Beri hadiah untuk menaikkan trust |
| `.kenangan [nomor\|nama]` | Lihat album kenangan |
| `.nikah [nomor\|nama]` | Menikah jika trust minimal 100 |
| `.quest [nomor\|nama]` | Lihat progres misi harian |

#### Level hubungan

| Level | Syarat Trust |
| --- | --- |
| Kenalan | 0–24 |
| Dekat | 25–49 |
| Pacar | 50–74 |
| Tunangan | 75–99 |
| Menikah | `.nikah` berhasil (minimal trust 100) |

#### Mood pasangan

| Mood | Kondisi |
| --- | --- |
| 😊 Senang | < 6 jam |
| 😌 Tenang | 6–23 jam |
| 🥺 Kangen | 24–47 jam |
| 😐 Bosan | 48–71 jam |
| 😤 Ngambek | ≥ 72 jam |

Jika pasangan sedang Kangen/Bosan/Ngambek, interaksi berikutnya memberi bonus **+1 trust**.

#### Misi harian `.quest`

1. Ajak ngobrol — `.obrol` atau `.sayang`
2. Beri hadiah — `.kasihhadiah`
3. Kencan / tantangan — `.kencan` atau `.tantangan`

Hadiah 3/3: **+3 trust, +50 EXP, +Rp500**. Diklaim otomatis saat misi ketiga selesai, sekali per hari per pasangan.

#### Pernikahan `.nikah`

- Minimal trust/rasa sayang: `100`.
- Status menikah tampil di kartu, profil, album, dan harem.
- Pada harem Premium, setiap pasangan bisa dinikahi saat trust-nya sudah 100.

#### AI memory Gemini

- Riwayat percakapan per pasangan disimpan di `partner.aiHistory`.
- Maksimal 16 pesan terakhir (`roleplay.aiMemoryMessages`).
- System prompt Gemini mencakup nama karakter, anime, nama/gender user, level, mood, status menikah, kencan terakhir, hadiah terakhir, dan momen terakhir.
- Tanpa `GEMINI_API_KEY` atau saat error/limit/timeout → fallback ke engine lokal.

---

## AI, Media & Tools

### Gemini

- Service: `src/lib/services/gemini.js`
- Integrasi: `src/lib/roleplay/chat.js`
- Env: `GEMINI_API_KEY` (atau `GOOGLE_API_KEY` / `GOOGLE_GENAI_API_KEY`)
- Model: `GEMINI_MODEL` (default `gemini-3.5-flash-lite`)
- Fallback model: `gemini-3.1-flash-lite`, `gemini-2.5-flash-lite`, `gemini-2.5-flash`

### Wink AI

Command:

```text
.wink                          → AI UHD (default) foto/video
.wink hd                       → HD
.wink superhd                  → Super HD
.wink portrait                 → Portrait
.wink super-res 4k            → Super Resolution 1080p/2k/4k/8k
.wink old-photo-restore       → Restore foto lama
.wink text-erase              → Hapus tulisan
.wink watermark-erase         → Hapus watermark (video)
.wink frame-interpolation     → Interpolasi frame (video)
.wink features                 → Daftar 21 fitur
.wink help                     → Bantuan
```

Kirim atau reply foto/video dengan caption command di atas. Maksimal media **150 MB**.

### Typography Video

```text
.typography                     → mulai sesi foto (HD 1080p 60fps)
.typography ringan              → mulai sesi 720p 30fps
.typography batal               → batalkan
.typography                     → render setelah semua foto terkirim
```

- Maksimal **10 foto**, **20 MB per foto**.
- Foto dipakai bergantian di setiap bagian animasi.
- Timer sesi 5 menit, di-reset setiap foto baru.
- Membutuhkan `ffmpeg`.
- Font di-cache di `database/.typography-cache`.

### Brat Sticker

Semua hasil berupa **stiker WebP 512×512** (bukan gambar biasa).

```text
.brat <teks>                      → stiker BRAT, latar putih default
.brat <warna> <teks>              → latar warna custom (mis. .brat pink i think so)
.brat --color <warna> <teks>      → latar warna custom
.brat --text <warna> <teks>       → warna teks custom (opsional)
.brats <teks>                     → alias stiker
.bratsticker <teks>               → alias stiker
```

**Contoh:**
```text
.brat i think so
.brat pink brat summer
.brat --color #8ACE00 brat
.brat --color black --text white hello
```

- Default warna: **latar putih `#FFFFFF` dengan teks hitam**; warna teks otomatis menyesuaikan kontras bila latar diganti.
- Warna bisa berupa hex `#RRGGBB` / `#RGB` atau nama: `putih`, `hitam`, `merah`, `pink`, `hijau`, `biru`, `kuning`, `ungu`, `oranye`, `abu`, `lime`, `cyan`, `emas`, `navy`, `tosca`, dll.
- Bisa juga reply pesan teks lalu ketik `.brat` / `.brats` untuk memakai teks pesan tersebut.
- Teks otomatis diubah menjadi lowercase, **emoji didukung** (dirender memakai Noto Color Emoji bila tersedia), karakter kontrol dibersihkan, maksimal **300 karakter**.
- Ukuran font menyesuaikan otomatis hingga area gambar terisi; teks yang isinya emoji saja dipecah rapi per baris dan diperbesar agar tidak tampil kecil.
- Latar diberi sheen/grain halus dan teks diberi blur halus 0,65px; ukuran font menyesuaikan otomatis, kata tidak dipotong, baris dibungkus rapi agar muat di tengah.
- Output memakai `makeSticker` (`sharp` WebP 512×512) dengan metadata pack bot.
- Font memakai sans-serif sistem (Nimbus Sans / Liberation Sans / FreeSans / DejaVu Sans) dengan fallback Arial/Helvetica.
- Service: `src/lib/services/brat.js`
- Plugin: `src/plugins/tools/brat.js`

### Fake Chat WhatsApp

Membuat **gambar fake chat WhatsApp** berukuran lebar 720px (tinggi menyesuaikan jumlah pesan) lewat canvas.

```text
.fakechat <Nama Kontak> | <kiri>: <pesan> | <kanan>: <pesan>
.fakewa <Nama Kontak> | <kiri>: <pesan> | <kanan>: <pesan>
```

Bisa juga ditulis per baris (Enter):
```text
.fakechat Raka
dia: Halo, lagi apa?
aku: Cuma lagi ngopi
dia: Gpp, cuma kangen aja 😋
aku: Yaudah sini main
```

Label sisi:
- **Kiri (masuk):** `dia:`, `kamu:`, `teman:`, `kiri:`, `masuk:` — atau label nama kontak, mis. `Raka:`.
- **Kanan (keluar):** `aku:`, `saya:`, `kanan:`, `keluar:`.
- **Tanpa label** otomatis bergantian kiri/kanan.
- Pemisah bubble: garis baru atau `|`.

Opsi:
- `--terang` / `--light` — tema WhatsApp terang (default gelap).
- `--jam 09.41` / `--time 09:41` — atur jam awal bubble; jam berikutnya bertambah 1 menit.
- `--judul Raka` / `--title Raka` — set nama kontak manual.

Contoh:
```text
.fakechat Raka | dia: Halo | aku: Hai
.fakechat Raka --terang --jam 20:15
dia: udah makan?
aku: belum
```

Detail:
- Bubble masuk memakai warna `#202C33`, bubble keluar `#005C4B`, ekor bubble, centang ganda biru, timestamp otomatis, header `online`, avatar artwork `assets/issei-art.jpg` (fallback inisial berwarna), status bar, dan input `Ketik pesan`; font dan proporsi mengikuti tampilan WhatsApp asli, tinggi canvas mengikuti jumlah pesan.
- Mendukung multiline dalam satu bubble dengan menulis `\n` di teks pesan.
- Maksimal **24 bubble**, **400 karakter per bubble**, total **3000 karakter**.
- Bisa juga reply pesan teks lalu ketik `.fakechat` untuk memakai teks pesan tersebut.
- Output JPEG dikirim sebagai gambar WhatsApp dengan caption ringkas.
- Service: `src/lib/services/fakeChat.js`
- Plugin: `src/plugins/tools/fakechat.js`

### iPhone Quick Chat (IQC)

Membuat **gambar chat ala iPhone / iMessage** (Quick Chat) lewat canvas, lebar 720px dengan tinggi menyesuaikan jumlah pesan.

```text
.iqc <Nama Kontak> | <kiri>: <pesan> | <kanan>: <pesan>
.quickchat <Nama Kontak> | <kiri>: <pesan> | <kanan>: <pesan>
.iphonechat <Nama Kontak> | <kiri>: <pesan> | <kanan>: <pesan>
```

Contoh per baris:
```text
.iqc Raka
dia: Halo, lagi apa?
aku: Cuma lagi ngopi
dia: Enak dong 😋
aku: Yaudah sini main
```

Label sisi dan pemisah sama dengan `.fakechat`:
- **Kiri (masuk):** `dia:`, `kamu:`, `teman:`, `kiri:`, `masuk:`, atau nama kontak.
- **Kanan (keluar):** `aku:`, `saya:`, `kanan:`, `keluar:`.
- Tanpa label → otomatis bergantian kiri/kanan.
- Pemisah bubble: garis baru atau `|`.

Opsi:
- `--gelap` / `--dark` — tema iPhone gelap (default terang).
- `--jam 20:15` / `--time 20:15` — atur jam status bar dan label waktu chat.
- `--judul Raka` / `--title Raka` — set nama kontak manual.

Detail:
- Tampilan iPhone: status bar dengan Dynamic Island, jam, sinyal, Wi-Fi, baterai; header center dengan avatar artwork `assets/issei-art.jpg`, nama kontak + chevron, tombol kembali biru, dan ikon FaceTime.
- Bubble masuk abu-abu (`#E9E9EB` terang / `#26252A` gelap), bubble keluar biru iMessage (`#0A84FF`) dengan ekor bubble, plus status `Terkirim` di bawah pesan keluar terakhir.
- Input bar `iMessage` dengan tombol plus, waveform audio biru, dan home indicator iPhone.
- Mendukung multiline dalam satu bubble dengan menulis `\n`.
- Maksimal **24 bubble**, **400 karakter per bubble**, total **3000 karakter**.
- Bisa reply pesan teks lalu ketik `.iqc` untuk memakai teks pesan tersebut.
- Output JPEG dikirim sebagai gambar WhatsApp dengan caption ringkas.
- Service: `src/lib/services/quickChat.js`
- Plugin: `src/plugins/tools/iqc.js`

### VS Code Lyric Video

Membuat **video MP4 bergaya VS Code** yang mengetik lirik lagu secara sinkron, sebagai command terpisah dari `.mograph`.

**Mode otomatis (judul lagu / link YouTube):**
```text
.vscode Hindia Evaluasi
.vscode https://youtube.com/watch?v=...
.vscode The Vamps Somebody To You --start 00:00 --end 00:35
.code Hindia Evaluasi
.codeeditor Hindia Evaluasi
```

**Mode manual (reply audio + lirik):**
```text
.vscode --judul Somebody To You --artis The Vamps | I used to wanna be a billionaire | but every time I look at you
```

Atau per baris:
```text
.vscode --judul Somebody To You --artis The Vamps
I used to wanna be a billionaire
but every time I look at you
all the lights are shining bright
and I just don’t care at all...
```

Opsi:
- `--start <waktu>` / `--end <waktu>` — potong durasi video.
- `--offset <detik>` — geser waktu lirik.
- `--judul <judul>` / `--artis <artis>` — metadata untuk mode manual.
- `--doc` — kirim sebagai dokumen MP4.

Detail:
- Video vertikal **720×1280** (9:16) bertema code editor gelap: title bar, tab `<judul>.js` + `perasaan.js`, breadcrumb, gutter line number, syntax highlight JavaScript natural (keyword lavender, fungsi biru, string sage, angka amber, komentar redup) tanpa blok pink.
- File yang ditampilkan adalah **kode JavaScript asli yang bisa dijalankan**: helper `rapikan`, `pecah`, dan `segmen` memproses teks; `bagianAwal`, `bagianInti`, dan `bagianAkhir` menyusun segmen lirik; `rangkai` mengurutkan hasil; lalu `console.log` mencetak lagu. Baris lirik secarafisik disisipkan sebagai string di fungsi masing-masing.
- Lirik panjang otomatis dibungkus menjadi beberapa baris editor dengan indentasi lanjutan, jadi tidak ada lompatan pan horizontal dan semua kata tetap terbaca.
- Kamera bergerak **vertikal halus** dengan transisi berbasis jarak baris; kata aktif mendapat highlight hangat + spotlight + spark, kata yang sudah lewat menjadi ghost redup+blur, baris sekitar blur, tepi editor fade, dan ada sweep cahaya saat pindah baris.
- Lirik diketik baris demi baris tepat mengikuti timestamp LRC: prefix/kutip baris langsung tampil, hanya isi lirik yang dianimasikan dengan tempo adaptif yang seimbang antar baris (dibatasi kecepatan min/maks dan tetap selesai sebelum baris berikutnya); lirik yang belum waktunya belum ditampilkan.
- Panel terminal bergaya ombak: ribbon gelombang bergerak di background dan teks/prompt berayun halus mengikuti waktu.
- Panel terminal muncul bertahap dari bawah dengan efek ombak halus: tab `MASALAH`/`KELUARAN`/`KONSOL DEBUG`/`TERMINAL`, log diagnostik generik (`galat`/`awas`) per baris tertentu, prompt `~/<artis>`, command `node <judul>.js`, status selesai, dan kode keluar.
- Setelah baris lirik terakhir mulai tampil, kamera perlahan zoom-out memperlihatkan lebih banyak baris, lalu crossfade ke **final card**: snapshot jendela editor lengkap (sidebar explorer, code, terminal, status bar magenta) di atas, judul lagu besar, baris `// Artis • exit code: 0/2`, dan waveform pink-lavender animasi.
- Mode otomatis memakai `resolveSong()` dan `fetchLyrics()` dari `bratVideo.js` (LRCLIB, prioritas lirik sinkron); segmen intro judul dibuang agar tidak duplikat. Mode manual menerima audio kiriman/reply + lirik biasa atau LRC bertimestamp.
- Render video berat dijalankan di worker thread dengan antrean (`src/lib/services/mediaRenderWorker.js`) agar bot tetap responsif.
- Output: **MP4 H.264 + AAC 160kbps 44.1kHz stereo**, **720×1280**, **30fps**, `+faststart`, thumbnail JPEG final card, audio sinkron dengan potongan.
- Service: `src/lib/services/vscodeVideo.js` (renderer UI: `src/lib/services/vscodeCanvas.js`)
- Plugin: `src/plugins/tools/vscode.js`

### Brat Video

Membuat **video lirik bergaya BRAT** (frame teks BRAT + audio lagu) dalam format MP4.

**Mode otomatis — cari lagu & lirik sendiri:**
```text
.bratvideo <judul lagu>
.bratvideo <link youtube>
.bratvideo Hindia Evaluasi --color pink
.bratvideo --color #8ACE00 --text black Hindia Evaluasi
```

**Mode manual — audio sendiri + lirik:**
```text
Reply audio lagu, lalu ketik:
.bratvideo <lirik>

Atau kirim dokumen audio dengan caption:
.bratvideo <lirik>
```

Contoh lirik multi-baris / LRC:
```text
.bratvideo [00:13.28] perjalanan membawamu
[00:18.14] bertemu denganku, ku bertemu kamu
[00:26.59] sepertimu yang kucari
```

**Potong durasi (opsional):**
```text
.bratvideo --start 00:09 --end 00:31 Hindia Evaluasi
.bratvideo Hindia Evaluasi 00:09 00:31
.bratvideo Hindia Evaluasi --start 00:09
.bratvideo Hindia Evaluasi --end 00:31
.bratvideo 00.09 00.31 Hindia Evaluasi
```

- Format waktu: `00:09`, `00.09`, `1:02`, `01:02:03`, atau detik langsung `9` / `9.5`.
- Jika hanya `--start`, video berjalan dari waktu itu sampai habis (atau batas maksimal).
- Jika hanya `--end`, video diambil dari awal sampai waktu itu.
- Untuk lirik LRC, timestamp absolut lagu otomatis digeser relatif ke awal potongan sehingga lirik tetap sinkron.
- Untuk lirik teks biasa tanpa timestamp, baris lirik dibagi rata sepanjang durasi potongan.
- Caption hasil menampilkan `✂️ Potongan: 0:09 – 0:31`.

**Opsi:**
- `--start <waktu>` / `--end <waktu>` — potong durasi video (contoh `--start 00:09 --end 00:31`)
- `--color <warna>` — warna latar (default putih `#FFFFFF`)
- `--text <warna>` — warna teks (default otomatis menyesuaikan kontras)
- `--offset <detik>` — geser waktu lirik (contoh `--offset 0.5` atau `--offset -0.5`)
- `--doc` — kirim hasil sebagai dokumen MP4 (lebih mudah diunduh)
- Bisa hex `#RRGGBB`/`#RGB` atau nama warna seperti `pink`, `hitam`, `putih`, `hijau`, `biru`, `kuning`, `ungu`, `oranye`, `abu`, `lime`, `cyan`, `emas`, `navy`, `tosca`.

Setiap scene aplikasi memakai ikon brand masing-masing: badge orb berwarna di header/sudut scene, orbit ikon di intro, dan dock ikon di outro.

**Detail proses:**
- Sumber lagu otomatis: pencarian YouTube via `yt-search`; audio diunduh berurutan `yt-dlp` → `y2down.cc` → `ytmp4.si` → `flvto.world`, diulang sampai 2 putaran bila semua gagal. `yt-dlp` dipakai lebih dulu bila tersedia.
- Sumber lirik otomatis: LRCLIB (`https://lrclib.net/api/search`), memilih hasil dengan `syncedLyrics` bila tersedia dan durasi paling cocok dengan audio (durasi audio diukur aktual via ffprobe sebelum mencari lirik); fallback ke `plainLyrics`.
- Lirik tampil **kata per kata** di setiap baris (karaoke reveal): kata berikutnya baru muncul setelah kata sebelumnya, tidak langsung satu kalimat. Urutan waktu kata memakai bobot suku kata/panjang kata; durasi reveal mengikuti durasi baris itu sendiri (maks. 6 detik) supaya baris tempo cepat tetap pas. Untuk teks emoji-only, setiap emoji muncul bergantian.
- Transisi tanpa jeda kosong: baris lama berhenti tepat di timestamp, baris baru langsung muncul dengan animasi scale/slide halus; kata berikutnya muncul dengan fade singkat dan tidak bertumpuk dengan baris lama. Judul di intro ditampilkan utuh (tidak kata per kata).
- Audio dan video dimulai dari detik 0; frame dirender per frame mengikuti `fps` (default 30fps), jadi tidak ada drift akumulatif. Lirik LRC muncul sesuai timestamp.
- Semua baris dari sumber lirik yang dipakai ditampilkan (tidak dipotong). Lirik sinkron LRC dipakai apa adanya; sebelum lirik pertama (intro) tampil **judul lagu saja** (nama artis, `ft.`, zero-width char, dan embel-embel seperti `(Official Music Video)` / `(lyrics)` dibuang).
- Lirik biasa tanpa timestamp dibagi rata sepanjang durasi audio (perkiraan). Pisahkan baris dengan enter, `|`, atau ` / `; kalimat panjang bertanda baca `.`, `!`, `?` dipecah otomatis per kalimat. Untuk sinkron persis, gunakan LRC bertimestamp atau mode otomatis yang mengambil `syncedLyrics` dari LRCLIB.
- Opsi `--offset <detik>` (mis. `--offset 0.5` atau `--offset -0.5`) menggeser waktu lirik bila timbangan LRCLIB terasa terlalu cepat/lambat.
- Setiap baris lirik dirender sebagai teks BRAT 720×720 memakai `brat.js` di atas background tetap (default latar putih, teks hitam, emoji didukung, font menyesuaikan otomatis).
- Output: **MP4 H.264 + AAC 160kbps 44.1kHz stereo**, 720×720, 30fps, `+faststart`, dengan metadata `seconds`, `width`, `height` disertakan saat dikirim. Audio dinormalisasi (`aresample=async=1:first_pts=0`) agar mulai tepat di detik 0. Default dikirim sebagai video; gunakan `--doc` atau fallback otomatis untuk menerima file MP4 yang lebih mudah diunduh.
- Batas default: durasi maksimal **10 menit** dan audio maksimal **25 MB**. Lebih dari batas durasi akan dipotong.
- File sementara dihapus otomatis setelah render.
- Render video berat dijalankan di worker thread terpisah dengan antrean (`src/lib/services/mediaRenderWorker.js`) agar event loop bot tetap responsif saat render berlangsung.
- Service: `src/lib/services/bratVideo.js`
- Plugin: `src/plugins/tools/bratvideo.js`

### Lyric Video (Kinetic Typography)

Fitur `.lyricvideo` membuat video lirik bergaya kinetic typography: kata muncul satu per satu dengan animasi scale/slide/rotate, font bervariasi, warna aksen, background terang/gelap bergantian, dan intro album cover bergaya referensi.

**Mode otomatis — lagu & lirik dicari sendiri:**
```text
.lyricvideo Hindia Evaluasi
.lyricvideo https://www.youtube.com/watch?v=...
.lyricvideo Hindia Evaluasi --start 00:09 --end 00:31
.lyricvideo Hindia Evaluasi --color pink
```

**Mode manual — audio sendiri + lirik:**
```text
Reply audio lagu, lalu ketik:
.lyricvideo <lirik>

Atau kirim dokumen audio dengan caption:
.lyricvideo <lirik>

Lirik LRC bertimestamp juga didukung:
[00:12.50] baris lirik pertama
[00:16.20] baris lirik kedua
```

**Potong durasi (opsional):**
```text
.lyricvideo --start 00:09 --end 00:31 Hindia Evaluasi
.lyricvideo Hindia Evaluasi 00:09 00:31
.lyricvideo Hindia Evaluasi 00.09 00.31
.lyricvideo Hindia Evaluasi --start 00:09
.lyricvideo Hindia Evaluasi --end 00:31
```

**Opsi lain:**
- `--color <warna>` / `--accent <warna>` / `-c` — warna aksen (default crimson `#B3203A`); bisa hex atau nama warna.
- `--offset <detik>` — geser waktu lirik (mis. `0.5` / `-0.5`).
- `--doc` — kirim hasil sebagai dokumen MP4.

**Detail proses:**
- Sumber lagu otomatis memakai `resolveSong()` dari `bratVideo.js`: pencarian `yt-search`, audio `yt-dlp` → `y2down.cc` → `ytmp4.si` → `flvto.world` dengan retry.
- Sumber lirik otomatis memakai `fetchLyrics()` dari `bratVideo.js`: LRCLIB (`https://lrclib.net/api/search`), memprioritaskan `syncedLyrics` yang durasinya cocok.
- Album cover intro diambil dari thumbnail YouTube lagu (fallback cover BRAT bertuliskan judul lagu). Scene intro menampilkan cover ala polaroid, piringan hitam (vinyl) berputar, marquee judul bergerak, garis zigzag, dan sparkle dekoratif.
- Setiap baris lirik dibagi menjadi kata-kata; waktu kemunculan kata memakai bobot suku kata dan durasi baris (maks. 6 detik per baris).
- Efek kinetic: kata masuk dengan fly-in + scale overshoot + rotasi, kata aktif membesar dan memudar ke ukuran normal, gerakan idle halus, variasi ukuran/font/warna kata, dan posisi blok bergantian (tengah/kiri/kanan).
- Efek transisi: camera punch zoom, tilt, shake singkat, flash aksen, dan glitch RGB split di awal setiap baris.
- Efek background: spotlight bergerak, glow aksen lembut, partikel kecil melayang, grain halus.
- Tema visual: 2 baris terang (`#F3F0E9`) lalu 2 baris gelap (`#0A0A0D`) bergantian; baris intro album selalu terang.
- Font memakai font sistem yang diregistrasi ke canvas: Nimbus Sans, Nimbus Sans Narrow, URW Gothic, C059, Nimbus Mono PS, Z003, dan Noto Color Emoji (dengan fallback Arial/DejaVu).
- Output: **MP4 H.264 + AAC 160kbps 44.1kHz stereo**, **720×720**, **30fps**, `+faststart`, audio mulai tepat di detik 0.
- Batas default mengikuti `config.bratVideo`: maksimal 10 menit dan audio 25 MB.
- Render video berat dijalankan di worker thread terpisah dengan antrean (`src/lib/services/mediaRenderWorker.js`) agar event loop bot tetap responsif saat render berlangsung.
- Service: `src/lib/services/lyricVideo.js`
- Plugin: `src/plugins/tools/lyricvideo.js`

### SoundCloud Downloader

Mengunduh audio dari track SoundCloud publik lewat `.soundcloud`, baik memakai link track maupun judul lagu.

```text
.scsearch Hindia Evaluasi
.scs Hindia Evaluasi --n 10
→ balas pesan hasil dengan: 1
→ balas pesan hasil dengan: 1 canvas
.soundcloud https://soundcloud.com/artist/track
.soundcloud https://soundcloud.com/artist/track --128
.soundcloud Hindia Evaluasi
.soundcloud Hindia Evaluasi --doc
```

Cari lagu lalu unduh hasilnya:
- `.scsearch <judul>` / `.scs <judul>` — menampilkan daftar hasil bernomor (judul, artis, durasi, jumlah play), tanpa link.
- `.scsearch <judul> --n 10` — batasi jumlah hasil 1–10 (default 5).
- **Balas (reply) pesan daftar hasil dengan nomor**, mis. `1` — unduh audio hasil tersebut.
- **Balas `1 canvas`** pada pesan daftar hasil — buat Lyric Canvas dari hasil tersebut.
- `.soundcloud <link / judul>` — unduh langsung tanpa lewat daftar pencarian.

Opsi:
- `--320` — kualitas 320 kbps MP3 (default).
- `--128` — kualitas 128 kbps MP3, lebih cepat dan hemat data.
- `--doc` — kirim audio sebagai dokumen MP3, bukan voice/audio biasa.

**Detail proses:**
- Sumber scrape utama: `https://www.soundcloud-downloader.net`
  - `POST /api/resolve` dengan `{ url, format: 'MP3', quality: '320kbps' | '128kbps' }` untuk metadata (judul, artis, durasi, artwork) dan `job_id`/`downloadUrl`.
  - Bila status belum siap, service mem-poll `GET /api/status/<job>/`.
  - Berkas diambil dari `GET /api/file/<job>`; unduhan memakai Range paralel 4 koneksi per 1 MB bila server mendukung `Accept-Ranges`, dengan fallback unduhan biasa.
- Fallback otomatis: `yt-dlp --extract-audio --audio-format mp3 --audio-quality 0` bila situs scrape gagal atau berkas tidak bisa diunduh.
- Pencarian lagu di `https://soundcloud.com/search?q=` dibaca lewat endpoint publik `api-v2.soundcloud.com/search/tracks`; service mengambil `client_id` publik dari asset JS `soundcloud.com` lalu memilih kandidat berdasarkan kecocokan judul, artis, dan urutan hasil. Fungsi: `searchTracks()` di `src/lib/services/soundcloud.js`.
- Hasil pencarian disimpan per chat dan per ID pesan selama 10 menit; membalas pesan daftar dengan nomor memilih track dari pesan tersebut (bukan dari command nomor).
- Link yang diterima: `soundcloud.com`, `m.soundcloud.com`, `on.soundcloud.com`, atau teks yang berisi URL SoundCloud. Link playlist/album saat ini ditolak dengan pesan agar mengirim link satu track.
- Output dikirim sebagai audio MP3 (atau dokumen dengan `--doc`), dengan artwork/kartu info berisi judul, artis, durasi, ukuran, dan kualitas.
- Batas ukuran berkas: 150 MB. Timeout unduhan situs: hingga 180 detik, dengan retry per request/chunk.
- Service: `src/lib/services/soundcloud.js`
- Plugin: `src/plugins/downloader/soundcloud.js`

### Cari & Unduh TikTok

Mencari video TikTok publik lalu menampilkan daftar hasil bernomor lewat `.ttsearch` / `.tts`.

```text
.ttsearch hindia evaluasi
.tts hindia evaluasi --n 10
→ balas pesan hasil dengan: 1
→ balas pesan hasil dengan: 1 mp3
```

**Cara pilih hasil:**
- Balas (reply) pesan daftar hasil dengan angka, mis. `1` → unduh video TikTok hasil tersebut.
- Balas `1 mp3` → ambil audio MP3 hasil tersebut.
- Pilihan hanya berlaku bila membalas pesan daftar hasil yang sesuai; command `.tt <nomor>` tanpa reply ditolak.

**Detail proses:**
- Sumber pencarian: TikWM `https://tikwm.com/api/feed/search/?keywords=<query>&count=<n>&cursor=<n>` (halaman `https://tikwm.com/`).
- Plugin menormalkan hasil: `video_id`, judul, author (`nickname`, `unique_id`, avatar), durasi, cover, statistik (play, like, comment, share, download, collect), waktu buat, dan URL internal track.
- Search dibatasi 1–10 hasil (default 5), dengan throttle ±1,15 detik dan retry otomatis bila TikWM membalas `Free Api Limit: 1 request/second.`.
- Hasil disimpan per chat dan per ID pesan selama 10 menit; balasan `1` / `1 mp3` mengambil video/audio dari daftar yang dibalas.
- Output pencarian hanya menampilkan judul, author, durasi, dan statistik; URL/link tidak dikirim ke chat.
- Optimasi kecepatan: hasil pencarian TikWM langsung dipakai untuk unduhan (tanpa request resolve kedua), cache query pencarian 5 menit, video yang sudah H.264/AAC langsung dikirim tanpa re-encode, video H.264 tanpa audio hanya di-mux dengan `-c:v copy`, dan audio musik hanya diunduh bila video tidak punya audio.
- Semua scraper TikTok — pencarian TikWM, unduhan video/HD/carousel/MP3, profil publik, dan hook balasan — digabung dalam satu file `src/plugins/downloader/tiktok.js` tanpa file service TikTok terpisah.
- Plugin: `src/plugins/downloader/tiktok.js` (semua fitur TikTok: search, download, MP3, profil)

### Lyric Canvas

Membuat gambar kartu lirik 1080×1080 bergaya glass card lewat `.canvas` / `.lyriccanvas`.

```text
.canvas Hindia Evaluasi
.canvas Malam Ini | malam ini kita menari | sampai pagi nanti | jangan lepas tanganku
→ dari hasil .scsearch: balas pesan daftar dengan: 1 canvas
```

Mode lirik manual multi-baris:
```text
.canvas Judul Lagu
baris lirik pertama
baris lirik kedua
```

**Cara kerja:**
- `.canvas <judul lagu>` mencari track teratas di SoundCloud (untuk judul, artis, dan artwork), lalu mengambil lirik dari LRCLIB lewat `bratVideo.fetchLyrics()`.
- `.canvas <judul> | <lirik 1> | <lirik 2>` atau input multi-baris memakai lirik manual; artwork tetap dicari dari judul lagu bila tersedia, fallback ke `assets/issei-art.jpg`.
- Balas `1 canvas` pada pesan hasil `.scsearch` untuk membuat canvas dari track hasil tersebut.
- Maksimal 6 baris lirik ditampilkan; baris dipilih dari pengulangan chorus bila ada, atau bagian tengah lirik bila tidak ada pengulangan.
- Visual: background artwork blur + gradient gelap + glow oranye/ungu, glass card, chip `LYRIC CANVAS`, judul italic besar, artis, garis aksen, daftar lirik dengan baris pertama disorot, rail vertikal gradient, waveform dekoratif, dan noise halus.
- Output JPEG 1080×1080 kualitas 94.
- Service: `src/lib/services/lyricCanvas.js`
- Plugin: `src/plugins/canvas/lyriccanvas.js`

### Mograph Video

Fitur `.mograph` membuat video motion graphics ala TikTok edit dari lagu + lirik. Setiap baris lirik dikunci ke timestamp LRC lalu dibagi ke scene bergaya berbeda:

```text
.mograph The Vamps Somebody To You
.mograph https://www.youtube.com/watch?v=...
.mograph Hindia Evaluasi --start 00:09 --end 00:31
.mograph Hindia Evaluasi --color pink
```

Mode manual (reply/kirim audio lagu + lirik):

```text
.mograph <lirik>
```

Opsi:
- `--color <warna>` / `-c` — warna aksen (default merah `#E5383B`), nama warna atau hex.
- `--start <waktu>` / `--end <waktu>` — potong durasi; bisa juga di akhir sebagai `judul 00:09 00:31`.
- `--offset <detik>` — geser waktu lirik (mis. `0.5` / `-0.5`).
- `--doc` — kirim hasil sebagai dokumen MP4.

**Scene yang dipakai (berurutan, otomatis dibagi per durasi):**
- **Intro** — latar artwork blur + partikel, orbit ikon aplikasi (TikTok, Instagram, Spotify, YouTube, WhatsApp), kata italic glow muncul satu per satu (`@handle`, judul, `present`, `NOW!!!`).
- **Kinetic stack** — baris lirik bertumpuk besar dengan font italic, glow aksen, dan reveal per kata.
- **TikTok FYP** — artwork full-bleed Ken Burns, tab `Mengikuti`/`Untuk Kamu`, rail aksi kanan (like/komentar/simpan/share + jumlah), avatar follow, piringan berputar, caption `@handle`, hashtag, music ticker, dan progress bar.
- **Kartu Instagram** — story ring + avatar artwork, kartu post dengan Ken Burns, lirik reveal, love burst + floating hearts, action row, likes, caption mengetik, dan music ticker.
- **Post X** — tema hitam, header `Post`, avatar artwork + nama/verified badge, `@handle`, lirik reveal, timestamp/views, statistik, baris aksi, dan balasan.
- **Spotify** — artwork album, `NOW PLAYING`, judul/artis, lirik karaoke, progress bar, dan kontrol player.
- **WhatsApp** — bubble chat gelap/keluar hijau bergantian, centang biru, timestamp berurutan, header `online`, chip `HARI INI`, dan input `Ketik pesan`.
- **YouTube** — player 720×300 dengan artwork, lirik reveal, progress bar, judul/views/usia, channel + tombol Subscribe, tombol aksi, dan kartu deskripsi.
- **Telegram** — tema biru gelap, header avatar + `online`, gelembung keluar `#2B5278` / masuk `#182533`, centang biru, timestamp berurutan, indikator mengetik, dan input `Message`.
- **Discord** — server rail + sidebar channel (`# musik` aktif), pesan bot dengan badge `BOT`, embed `NOW PLAYING` ber-accent, thumbnail artwork, lirik reveal, progress + durasi, reaksi, dan input channel.
- **Apple Music** — artwork blur full-screen, header mini player + `Lyrics`, baris sebelumnya/aktif/berikutnya, lirik karaoke merah, progress + sisa waktu, dan kontrol player.
- **SoundCloud** — tema gelap oranye, kartu artwork, judul/artis/statistik, kontrol play, waveform batang dengan progres oranye, timestamp, lirik reveal, dan kolom komentar.
- **Threads** — tema terang, logo Threads, avatar artwork + verified badge, `@handle`, lirik bergaya post, baris suka/balasan/repost/share, dan kolom balasan.
- **Comments** — lirik utama di atas + panel komentar yang meluncur naik, tab `Teratas`/`Terbaru`, komentar diketik dengan avatar, like, dan scroll halus.
- **iMessage** — tampilan chat terang: bubble masuk abu-abu di kiri, bubble keluar biru di kanan, indikator mengetik, dan input `Message`.
- **Outro** — reveal judul bergaya metalik + stroke aksen + chromatic glitch, lalu kartu follow berisi avatar artwork, nama bot, search bar `@handle` mengetik, dan dock dua baris berisi semua platform dengan ikon berwarna sesuai aplikasinya.

**Detail proses:**
- Sumber lagu & lirik otomatis memakai `resolveSong()` dan `fetchLyrics()` dari `bratVideo.js` (LRCLIB, yt-dlp/y2down/ytmp4.si/flvto).
- Lirik LRC dipotong sesuai `--start`/`--end`; lirik tanpa timestamp dibagi rata sepanjang durasi.
- Teks lirik dirapikan otomatis (kutip/tanda baca, kapitalisasi kalimat, tag LRC dibuang, `...` → `…`), dipenggal seimbang dengan prioritas 1–2 baris, dan kata muncul tepat di timestamp tanpa menunggu jeda reveal.
- Segmen dikelompokkan per ±4–6 detik lalu dipetakan ke siklus platform `stack → TikTok → Instagram → X → Spotify → WhatsApp → YouTube → Telegram → Discord → Apple Music → SoundCloud → Comments → iMessage → Threads` (rotasi ditentukan judul/artis/durasi).
- Transisi antarsegmen tidak monoton: tiap jenis scene punya gaya masuk sendiri — `zoom` (kinetic stack), `glitch` (TikTok/outro), `flash` (Instagram), `slash` (X), `orbit` (Spotify), `slide-up` (WhatsApp), `cinema` (YouTube), `plane` (Telegram), `pixel` (Discord), `focus` (Apple Music), `wave` (SoundCloud), `panel` (Comments), `pop` (iMessage), dan `strip` (Threads). Durasi transisi adaptif 0,46–0,64 detik (dibatasi 44% durasi scene) dengan kilatan, garis sweep, ikon pesawat, wave, grid, atau potongan glitch sesuai gayanya, camera drift ringan, dan easing tanpa overshoot.
- Setiap scene aplikasi menampilkan badge ikon aplikasi yang sesuai (TikTok, Instagram, Spotify, WhatsApp, YouTube, Telegram, Apple Music, Comments, iMessage, kinetic stack) dengan ring warna brand; ikon Apple Music digambar khusus sebagai bagian dari `drawIcon`.
- Efek visual tambahan: mood warna per platform, soft light leak bergerak, shine sweep saat scene masuk, sparkle twinkle, partikel ambient, serta aura + ring berputar di kinetic stack — semua halus tanpa hentakan beat berlebihan.
- Sinkronisasi lirik: pemilihan LRCLIB mempertimbangkan judul, artis, dan durasi audio; intro tidak memotong lirik pertama dan baris terakhir tidak terpotong outro selama masih ada ruang durasi.
- Artwork `assets/issei-art.jpg` dipakai untuk backdrop blur, avatar, kartu post, album art, dan kartu follow.
- Teks memakai font sistem (Nimbus Sans Regular/Bold/BoldItalic/Narrow, URW Gothic, Nimbus Mono PS, Noto Color Emoji) yang diregistrasi ke canvas.
- Output: **MP4 H.264 + AAC 160kbps 44.1kHz stereo**, **720×552** (rasio 4:3 seperti referensi), **30fps**, `+faststart`, thumbnail JPEG, audio sinkron dengan potongan.
- Render video berat dijalankan di worker thread terpisah dengan antrean (`src/lib/services/mediaRenderWorker.js`) agar event loop bot tetap responsif saat render berlangsung.
- Service: `src/lib/services/mograph.js`
- Plugin: `src/plugins/tools/mograph.js`

### Ping & Runtime

```text
.ping
.ping --light
.ping --dark
.runtime
```

- Tema otomatis mengikuti jam WIB (18.00–05.59 → dark).
- `.ping` menampilkan gauge latensi, kualitas respon, RAM bot/VPS, CPU, disk, chart riwayat, dan statistik.
- `.runtime` menampilkan uptime bot/VPS, restart database, jadibot aktif, dan versi Node.

### Profile & SN

```text
.profile
.ceksn
```

- `.profile` mengirim canvas profil + caption teks lengkap.
- Foto profil WhatsApp diambil otomatis, fallback inisial.
- `.ceksn` menampilkan SN dengan tombol **📋 Salin SN**.

### Notifikasi GitHub ke Channel WhatsApp

Bot memantau commit terbaru dari repository GitHub lalu mengirim ringkasan perubahan ke channel WhatsApp yang sudah diatur dengan `.setch`. Mode realtime memakai pengecekan tiap **15 detik** (near-realtime, tetap mengikuti rate limit GitHub API).

Command owner:

```text
.setch <link saluran>                 → atur channel WA
.github <owner/repo> [branch]        → simpan repo GitHub
.github on                            → aktifkan pemantauan
.github off                           → matikan
.github interval <detik>             → atur interval (5–3600, default 15)
.github realtime                      → set interval 15 detik
.github now                           → cek commit sekarang / buat baseline
.github test                          → kirim contoh notifikasi ke channel
.github reset                         → hapus baseline
```

- Pemantauan memakai GitHub API (public repo tanpa token; isi `GITHUB_TOKEN` untuk private repo atau limit lebih aman).
- Pengecekan pertama membuat baseline dan tidak mengirim notifikasi lama.
- Jika ada commit baru, bot mengirim kartu ringkas:
  - header repo, branch, dan waktu commit
  - statistik jumlah commit, file, dan folder
  - daftar pesan commit bernomor beserta author
  - daftar folder terdampak beserta jumlah file
  - daftar file berubah dengan ikon status (`➕`/`✏️`/`➖`/`🔁`) + jumlah baris ditambah/dihapus
  - link compare GitHub; `.github test` menampilkan contoh dengan file nyata dari commit terakhir
- Channel diatur lewat `.setch` (atau `config.channel`).
- Service: `src/lib/services/githubUpdate.js`
- Plugin: `src/plugins/owner/github.js`

### Script GitHub (Source Code)

Fitur untuk semua pengguna untuk melihat source code yang dipakai bot langsung dari repository GitHub-nya lewat `.sc`.

```text
.sc                                    → ringkasan source code + struktur utama + bantuan
.sc info                              → info repo + commit terakhir
.sc list                              → daftar file root
.sc list src/plugins/owner           → daftar isi folder
.sc find soundcloud                  → cari nama file
.sc src/plugins/owner/github.js      → kirim file sebagai dokumen
.sc src/plugins/owner/github.js --text → kirim isi file sebagai teks (file kecil)
```

**Detail proses:**
- Repo diambil dari `GITHUB_REPO` di `.env`, atau remote `origin` pada `.git/config`; default `manzxy/IsseiMD`. Branch dari `GITHUB_BRANCH` (default `main`).
- Token memakai `GITHUB_TOKEN` / `GH_TOKEN` dari `.env`; tetap bisa membaca repo publik tanpa token.
- `info` memakai `GET /repos/{repo}` + `GET /repos/{repo}/branches/{branch}` + tree commit.
- `list` dan `find` memakai `GET /repos/{repo}/git/trees/{sha}?recursive=1` (cache 2 menit).
- `<path>` memakai `GET /repos/{repo}/contents/{path}?ref={branch}`; file dikirim sebagai dokumen dengan mimetype sesuai ekstensi, atau sebagai teks bila memakai `--text`.
- Output tidak menampilkan URL/link GitHub; hanya repo, branch, path, ukuran, dan informasi commit.
- Service: `src/lib/services/githubScript.js`
- Plugin: `src/plugins/info/sc.js`

---

## Auto Jadwal Sholat

Fitur otomatis mengirim pengumuman bergambar (caption berisi salam, jadwal hari ini, dan pesan doa) ke grup pada waktu Subuh, Dzuhur, Ashar, Maghrib, dan Isya, sekaligus melampirkan audio adzan.

### Perintah

```text
.autojadwalsholat                     → status + jadwal hari ini
.autojadwalsholat on / off            → aktif/matikan di grup
.autojadwalsholat kota <id|nama>      → atur kota (contoh: kota 1301 / kota bandung)
.autojadwalsholat jadwal              → jadwal hari ini
.autojadwalsholat audio on|off|<1-21> → atur audio adzan
.autojadwalsholat test [subuh|dzuhur|ashar|maghrib|isya] → kirim contoh
.autojadwalsholat sumber              → sumber data
```

Alias: `.autosholat`, `.jadwalsholat`, `.sholat`.

### Sumber data

- **Jadwal sholat:** `https://api.myquran.com/v2/sholat` (MyQuran) — data Bimas Islam Kementerian Agama RI.
  - Daftar kota: `https://api.myquran.com/v2/sholat/kota/semua`
  - Jadwal harian: `https://api.myquran.com/v2/sholat/jadwal/{cityId}/{year}/{month}/{day}`
  - Dokumentasi alternatif EQuran.id: https://equran.id/apidev/shalat
- **Audio adzan:** https://islamcan.com/audio/adhan/ — file `azan1.mp3` sampai `azan21.mp3`.
- Zona waktu disesuaikan otomatis: WIB (`Asia/Jakarta`), WITA (`Asia/Makassar`), WIT (`Asia/Jayapura`).

### Penyimpanan & penjadwalan

- Pengaturan per grup: `db.data.groups[jid].settings.autoJadwalSholat` (`enabled`, `cityId`, `cityName`, `audio`, `audioIndex`, `lastSentKey`, `lastSentAt`).
- Penjadwal berjalan setiap `config.autoJadwalSholat.tickSec` detik (default 20) dan mengirim bila sudah masuk waktu sholat dalam jendela `sendWindowMin` menit (default 5).
- Pengiriman dedup memakai `lastSentKey = "YYYY-MM-DD:namaSholat"`.
- Service: `src/lib/services/prayerTimes.js`
- Plugin: `src/plugins/group/autojadwalsholat.js`
- Catatan audio: audio diambil langsung dari IslamCan.com saat jadwal berbunyi. Untuk penggunaan komersial, baca halaman copyright sumber: https://islamcan.com/copyright.shtml

---

## Primbon Jawa

Fitur `.primbon` mengambil data langsung dari **PRIMBON.COM** lalu menampilkannya kembali dalam format WhatsApp yang ringkas.

### Perintah

```text
.primbon weton DD-MM-YYYY
.primbon jodoh Nama1 DD-MM-YYYY | Nama2 DD-MM-YYYY
.primbon mimpi <kata/cerita>
.primbon nama <nama>
```

Alias: `.weton`, `.primbonjawa`.

**Contoh:**
```text
.primbon weton 27-12-1998
.primbon jodoh Manzxy 27-12-1998 | Dewi 14-02-1999
.primbon mimpi ular masuk rumah
.primbon nama Manzxy
```

### Sumber scraping

- Weton: https://www.primbon.com/weton_jawa.htm
- Ramalan jodoh: https://www.primbon.com/ramalan_jodoh.htm
- Tafsir mimpi: https://www.primbon.com/tafsir_mimpi.htm
- Arti nama: https://www.primbon.com/arti_nama.htm

### Catatan teknis

- Scraper: `src/lib/services/primbon.js` (POST/GET form, parsing HTML dengan `cheerio`)
- Plugin: `src/plugins/tools/primbon.js`
- Cache hasil: 10 menit (`config.primbon.cacheMinutes`), timeout default 20 detik.
- Request ke Primbon.com diberi jeda sopan ±1,2 detik.
- Hasil weton menampilkan: weton, neptu (Pancasuda, Saptawara & Pancawara, Kamarokam), watak, hari naas, arah rumah, batu/permata, pekerjaan, sifat bisnis, dan gambaran rejeki.
- Hasil jodoh menampilkan 7 petung, skor bintang, persentase kecocokan, dan total skor.
- Disclaimer budaya & hiburan sudah disertakan di setiap hasil.

---

## Referensi Command Penting

| Area | Contoh Command |
| --- | --- |
| Umum | `.menu`, `.profile`, `.daftar`, `.setgender`, `.ceksn`, `.verify`, `.afk`, `.sc` (source code bot) |
| Roleplay | `.rp`, `.waifulist`, `.husbulist`, `.lamarwaifu`, `.lamarhusbu`, `.kencan`, `.kencani`, `.sayang`, `.obrol`, `.tantangan`, `.anniversary`, `.kasihhadiah`, `.kenangan`, `.harem`, `.nikah`, `.quest`, `.waifuku`, `.husbuku` |
| AI & Media | `.obrol`, `.wink`, `.typography`, `.brat`, `.brats`, `.bratvideo`, `.lyricvideo`, `.mograph`, `.canvas`, `.lyriccanvas`, `.lirikcanvas`, `.canvaslirik`, `.soundcloud`, `.scdl`, `.scmp3`, `.scsearch`, `.scs`, `.ttsearch`, `.tts`, `.tiktoksearch`, `.ttcari`, `.fakechat`, `.fakewa`, `.iqc`, `.quickchat`, `.iphonechat`, `.vscode`, `.code`, `.codeeditor`, `.ping`, `.hd`, `.s`, `.toimg` |
| Game | `.daily`, `.saldo`, `.slot`, `.top`, `.tg`, `.hint`, `.nyerah` |
| Grup | `.welcome`, `.antilink`, `.tagall`, `.hidetag`, `.kick`, `.detect`, `.settheme`, `.autojadwalsholat` |
| Primbon | `.primbon weton 27-12-1998`, `.primbon jodoh Manzxy 27-12-1998 | Dewi 14-02-1999`, `.primbon mimpi ular masuk rumah`, `.primbon nama Manzxy` |
| Jadibot | `.jadibot`, `.listjadibot`, `.stopjadibot` |
| Premium & Bayar | `.buyprem`, `.perpanjang`, `.batalbayar` |
| Owner/Pengelolaan | `.setting`, `.self`, `.public`, `.reload`, `.listplug`, `.svplug`, `.github`, `.backupsc` (kirim ZIP ke chat pribadi owner) |

Daftar lengkap sesuai instalasi: `.menu` atau `.allmenu`.

---

## Struktur Proyek

```text
IsseiMD/
├── index.js                    # shim → src/index.js
├── config.js                   # shim → src/config.js
├── ecosystem.config.js        # konfigurasi PM2
├── package.json
├── .env                        # kredensial lokal (jangan di-commit)
├── assets/
│   ├── banner.svg
│   ├── issei-art.jpg
│   ├── issei-thumb.png
│   ├── sholat.png
│   └── fonts/
├── scripts/
│   ├── dev.js                  # supervisor restart otomatis
│   ├── cleanup.js
│   ├── logout.js
│   ├── status.js
│   ├── license.js
│   └── scrape_myanimelist_characters.js
├── src/
│   ├── index.js                # koneksi WhatsApp, login, reconnect, lifecycle
│   ├── config.js               # konfigurasi (memuat .env)
│   ├── handler/                # parser, message, access, events, texts
│   ├── lib/
│   │   ├── wa/                 # engine zapo, facade sock, media, video playback
│   │   ├── bot/                # plugin loader, jadibot, cleaner, janitor
│   │   ├── core/               # configDefaults, logger, utils, aurora canvas
│   │   ├── data/               # database.js, economy.js
│   │   ├── roleplay/
│   │   │   ├── state.js        # pasangan, harem, level, mood, gender
│   │   │   ├── catalog.js      # dataset MAL + AniList + alias
│   │   │   ├── view.js         # tampilan katalog/karakter
│   │   │   ├── card.js         # canvas kartu waifu/husbu
│   │   │   ├── haremCard.js    # canvas dashboard harem
│   │   │   ├── chat.js         # engine chat lokal + Gemini
│   │   │   ├── challenges.js   # skenario tantangan
│   │   │   ├── anniversary.js  # anniversary & daily streak
│   │   │   ├── quest.js        # misi harian
│   │   │   └── sceneImage.js   # gambar suasana Pinterest
│   │   ├── services/
│   │   │   ├── gemini.js
│   │   │   ├── wink.js
│   │   │   ├── winkCli.mjs
│   │   │   ├── primbon.js
│   │   │   ├── typography/     # render.mjs, TYPO.xml, paper.jpg, audio.m4a
│   │   │   ├── pinterest.js
│   │   │   └── ...
│   │   ├── billing/            # payment KiPay, renewal, promotions, rental
│   │   └── web/                # server REST, auth, store SQLite, public
│   └── plugins/
│       ├── ai/                 ├── main/         ├── roleplay/
│       ├── anime/              ├── owner/        ├── sewa/
│       ├── downloader/         ├── plugin/       ├── tools/
│       ├── game/               ├── premium/
│       ├── group/              ├── interactive/
│       ├── info/               └── jadibot/
├── database/                   # runtime: db.json, webpanel.db, cache
├── session_zapo/               # runtime: sesi WhatsApp
└── sessions_jadibot/           # runtime: sesi jadibot lama
```

Runtime data yang **jangan di-commit/dibagikan**:

- `session_zapo/`, `sessions_jadibot/`
- `database/db.json`, `database/webpanel.db`, backup, cache
- `.env`, `verification-log.txt`
- `database/.wink_gid`, `database/.typography-cache/`

---

## Panel Web

Panel berjalan di port yang sama dengan HTTP keep-alive (`config.port`, default `3000`).

```text
http://localhost:3000/panel
https://panel.manzxy.biz.id/panel
```

Fitur utama:

- **UI baru lengkap:** `src/lib/web/public/css/v2-core.css`, `v2-site.css`, `v2-panel.css` — desain editorial baru dengan ikon SVG outline, landing/docs/status/offline baru, panel terang/gelap, dan tampilan mobile yang responsif tanpa blur berat.
- Dashboard jadibot, monitor, topup QRIS, transaksi, profil, dan menu owner.
- Login email/password, Google OAuth, GitHub OAuth.
- 2FA TOTP, rate limit login, session 12 jam.
- Tab **Sistem** khusus owner: telemetri CPU/RAM/disk/suhu dan grafik trafik pesan/command.
- Database panel: `database/webpanel.db` (SQLite via `node:sqlite`, butuh Node 22+).
- Health publik: `GET /api/health`, `GET /api/auth/providers`.
- Autentikasi: cookie sesi `mz_session` (HttpOnly) atau `Authorization: Bearer <token>`.

---

## Mengembangkan Plugin

Plugin berada di `src/plugins/<kategori>/<nama>.js`, memakai CommonJS.

```js
module.exports = {
    name: 'Contoh',
    command: ['contoh'],
    category: 'tools',
    description: 'Membalas teks pengguna',
    limit: 0,
    async execute(sock, m, { text, reply }) {
        await reply(`Teks: ${text}`);
    }
};
```

Properti akses: `rootOwner`, `owner`, `premium`, `group`, `private`, `admin`, `botAdmin`, `register`.

- Biaya limit diambil dari `limit` plugin atau `limit.freeCategories`.
- `execute()` yang mengembalikan `false` tidak memotong limit.
- Hook `before(m, ctx)` berjalan sebelum command dicari; return `true` menghentikan pemrosesan.
- Event socket lewat properti `events`.
- Helper tombol/carousel: `src/lib/wa/rich.js`.
- Canvas: `@napi-rs/canvas` lewat `src/lib/core/aurora.js`.

---

## Pemeriksaan & Deployment

```bash
npm run check
```

Perintah ini mengecek sintaks semua file `.js` dan `.mjs` di `src/` dan `scripts/`.

PM2:

```bash
npm ci
pm2 start ecosystem.config.js
pm2 save
pm2 logs IsseiMD
```

Operasional:

- Jangan menjalankan dua proses dengan sesi WhatsApp yang sama.
- Setelah `npm install` atau mengubah `.env`/config:
  `pm2 restart IsseiMD --update-env`
- Cek status: `pm2 status`
- Batasi akses port panel web dengan firewall/reverse proxy bila perlu.

### Catatan performa Typography

Pada server uji 3 core / RAM 6 GB / tanpa GPU:

- Ringan 720p 30fps: sekitar 20–30 detik, file ±2–3 MB.
- HD 1080p 60fps: sekitar 1 menit, file ±4–5 MB.

Waktu dapat berbeda tergantung CPU dan antrean.

---

## Keamanan Data

- **Jangan bagikan** `.env`, `session_zapo/`, `database/`, `verification-log.txt`, atau arsip backup.
- Ganti `ownerNumber` dan kredensial bawaan sebelum distribusi.
- API key Gemini/KiPay/Capriole jangan ditulis di source atau log.
- Root Owner memiliki akses penuh ke plugin berbahaya seperti `.eval`, `.exec`, edit file, dan upload plugin.
- Data dari layanan luar (MyAnimeList, AniList, Pinterest, Gemini, Wink/Meitu) mengikuti ketentuan masing-masing layanan.

---

## Terima Kasih

Terima kasih kepada:

- Semua pengguna dan siapa pun yang sudah mencoba IsseiMD, memberi masukan, dan melaporkan bug.
- [zapo-js](https://zapo.to/) sebagai pustaka WhatsApp Web API multi-device.
- [Fanzadigital/Wink-AI](https://github.com/Fanzadigital/Wink-AI) dan [ValdazGT/wink-ai](https://github.com/ValdazGT/wink-ai) untuk protokol dan CLI Wink AI.
- [NimzzAI/fitur](https://github.com/NimzzAI/fitur) untuk template dan renderer Typography Video.
- [MyAnimeList](https://myanimelist.net/) dan [AniList](https://anilist.co/) atas data karakter anime.
- [Pinterest](https://www.pinterest.com/) sebagai sumber gambar suasana kencan.
- [Google AI Studio / Gemini API](https://aistudio.google.com/) untuk layanan AI chat.
- Pengembang [Node.js](https://nodejs.org/), [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas), [sharp](https://sharp.pixelplumbing.com/), dan [ffmpeg](https://ffmpeg.org/).

---

## Troubleshooting

| Gejala | Penyebab & solusi |
| --- | --- |
| Bot diam | Cek `selfMode`, prefix, `ownerNumber`, dan `pm2 logs IsseiMD`. |
| Pairing/sesi gagal | Pastikan hanya satu proses memakai sesi. Hentikan proses lama, cek `session_zapo/*.sqlite.lock`, lalu `npm run login`. |
| Bad session / putus berulang | Hentikan instance lain, cek lock basi, lalu pairing ulang bila perlu. |
| Roleplay menolak user | Pastikan sudah `.daftar Nama.Umur.L/P` atau `.setgender L/P`. |
| `.obrol` masih lokal | Isi `GEMINI_API_KEY` di `.env`, lalu restart bot. |
| Gemini limit/error | Bot otomatis fallback ke engine lokal. |
| Typography gagal | Pastikan `ffmpeg` terpasang dan cache font dapat ditulis. |
| Wink gagal | Cek koneksi, ukuran media maks 150 MB, dan pesan error dari bot. |
| Canvas profil/ping tidak muncul | Pastikan `@napi-rs/canvas` terpasang dan koneksi media sehat; bot akan fallback ke teks. |
| Panel error setelah update | Hard refresh browser (Ctrl+Shift+R). |
| Perubahan `lib/`/config belum terasa | Restart bot penuh lewat PM2 / `npm start`. |

<div align="center">
<sub>IsseiMD v8.11.2</sub>
</div>
