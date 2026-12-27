const CHALLENGES = [
    {
        id: 'hujan',
        prompt: (n) => `Hujan turun deras saat kalian keluar dari toko. *${n}* menarik ujung lenganmu sambil menunjuk ke arah stasiun tua. "Kita berteduh dulu, atau lari saja?"`,
        options: [
            { label: 'Berteduh & ngobrol', score: 2, line: (n) => `Kalian berteduh di bawah atap stasiun. *${n}* menatap genangan air, lalu berkata, "Ternyata hujan tidak selalu menghalangi sesuatu. Kadang justru memberi alasan untuk berhenti."` },
            { label: 'Lari berdua', score: 1, line: (n) => `Kalian berlari menembus hujan. *${n}* tertawa sampai sulit bernapas. "Basah, tapi aku tidak menyesal."` },
            { label: 'Cari payung', score: 2, line: (n) => `Kamu mencari payung dan mengarahkannya lebih ke *${n}*. Ia pura-pura tidak melihat, tetapi bahunya bergeser lebih dekat padamu.` }
        ]
    },
    {
        id: 'langit',
        prompt: (n) => `*${n}* mengirim foto langit mendung tanpa caption. Beberapa detik kemudian ia menambahkan, "Aku sedang memikirkan sesuatu."`,
        options: [
            { label: 'Tanya pelan-pelan', score: 2, line: (n) => `Kamu bertanya pelan, tanpa mendesak. *${n}* tersenyum tipis. "Aku hanya ingin tahu apa ada orang yang siap mendengarku. Ternyata ada."` },
            { label: 'Kirim foto langit juga', score: 1, line: (n) => `Kamu membalas dengan foto langit dari tempatmu. *${n}* tertawa kecil. "Lucu. Kita melihat langit yang berbeda tapi semacam."` },
            { label: 'Ajak keluar', score: 2, line: (n) => `Kamu mengajaknya keluar sebentar. *${n}* menghirup udara dan menghembuskannya panjang. "Terima kasih. Aku butuh ini tanpa tahu cara memintanya."` }
        ]
    },
    {
        id: 'listrik',
        prompt: (n) => `Listrik di rumah tiba-tiba mati. *${n}* menyalakan lilin di meja lalu duduk di lantai. "Tidak ada sinyal, tidak ada TV. Jadi... kita ngapain sekarang?"`,
        options: [
            { label: 'Cerita masa kecil', score: 2, line: (n) => `Kamu mulai bercerita tentang masa kecil. *${n}* mendengarkan sambil menggambar pola di lantai. "Aku baru merasa kenal kamu lebih jauh," katanya pelan.` },
            { label: 'Main bayangan tangan', score: 1, line: (n) => `Kamu membuat bayangan hewan dengan tangan. *${n}* menebak dengan serius, lalu tertawa saat tebakannya salah total.` },
            { label: 'Diam & nikmati', score: 1, line: (n) => `Kalian duduk diam di dekat lilin. *${n}* bersandar ke bahumu. "Henning yang nyaman juga perlu, ya."` }
        ]
    },
    {
        id: 'masak',
        prompt: (n) => `*${n}* menatap wajan dengan ekspresi serius. Aroma dapur... cukup mencurigakan. Ia menoleh padamu. "Jangan bilang apa-apa. Coba dulu."`,
        options: [
            { label: 'Cicipi dengan berani', score: 2, line: (n) => `Kamu mencicipi tanpa ragu. Rasanya aneh, tapi kamu memuji usahanya. *${n}* menutup wajah dengan celemek. "Kamu itu... aku jadi malu tapi senang."` },
            { label: 'Bantu perbaiki rasa', score: 2, line: (n) => `Kamu mengajak *${n}* memperbaiki rasa bersama. Setelah beberapa kali coba, ia mengangkat sendok dengan bangga. "Ini versi kita."` },
            { label: 'Godain hasilnya', score: 1, line: (n) => `Kamu menggoda pelan. *${n}* pura-pura marah, tetapi ujung bibirnya naik. "Besok aku masak lagi. Kamu yang harus menghabiskan."` }
        ]
    },
    {
        id: 'telat',
        prompt: (n) => `Kamu baru membalas pesan *${n}* setelah empat jam. Ia melihat layar ponselnya, lalu menatapmu. "Sibuk?"`,
        options: [
            { label: 'Minta maaf & jelaskan', score: 2, line: (n) => `Kamu menjelaskan dengan jujur dan meminta maaf. *${n}* mengangguk. "Aku tidak marah karena kamu sibuk. Aku cuma khawatir. Kabari saja, ya."` },
            { label: 'Pura-pura lupa', score: 1, line: (n) => `*${n}* mendecak pelan. "Boong. Tadi kamu pegang ponsel, kan?" Tapi ia tetap menyodorkan kursi untukmu duduk.` },
            { label: 'Traktir dia', score: 1, line: (n) => `*${n}* menahan tawa. "Aku belum tentu memaafkan... tapi aku mau ikut."` }
        ]
    },
    {
        id: 'buku',
        prompt: (n) => `Di toko buku loak, *${n}* menemukan buku bersampul lusuh. "Ini kelihatan membosankan, tapi entah kenapa aku ingin membacanya bersama kamu. Mau?"`,
        options: [
            { label: 'Baca bareng', score: 2, line: (n) => `Kalian membaca bergantian satu paragraf. *${n}* memperbaiki bagian yang lucu, lalu menyandarkan kepalanya ke bahumu. "Suaramu enak didengar," bisiknya.` },
            { label: 'Beli untuk dia', score: 2, line: (n) => `Kamu mengambil buku itu dan menyerahkannya. *${n}* memegangnya seperti barang berharga. "Aku akan menulis nama kita di halaman pertama."` },
            { label: 'Cari buku lain', score: 1, line: (n) => `Kalian menyusuri rak bersama. Sesekali tangannya tak sengaja bersentuhan denganmu dan ia tersenyum tanpa menoleh.` }
        ]
    },
    {
        id: 'karakter',
        prompt: (n) => `*${n}* tiba-tiba bertanya, "Kalau aku jadi karakter anime yang menyebalkan, kamu masih mau dekat denganku?"`,
        options: [
            { label: 'Tetap mau', score: 2, line: (n) => `Kamu menjawab tanpa ragu. *${n}* menatapmu lama. "Jawabanmu terlalu cepat... tapi aku percaya."` },
            { label: 'Tergantung alasannya', score: 1, line: (n) => `Kamu menjawab jujur kalau kamu ingin tahu alasannya. *${n}* mengangguk. "Aku lebih suka kamu jujur daripada sekadar romantis."` },
            { label: 'Malah ikut menyebalkan', score: 1, line: (n) => `Kamu menirukan tingkah menyebalkan. *${n}* melempar bantal kecil ke arahmu sambil tertawa. "Aku menyerah sama kamu."` }
        ]
    },
    {
        id: 'game',
        prompt: (n) => `*${n}* mengambil controller dan menatapmu penuh tantangan. "Aku mau belajar game yang kamu suka. Tapi jangan sampai aku menang karena dikasihani."`,
        options: [
            { label: 'Ajari sabar', score: 2, line: (n) => `Kamu mengajarinya pelan-pelan. Saat akhirnya berhasil melewati level yang sulit, *${n}* menoleh dan menyalamin tanganmu dengan bangga.` },
            { label: 'Langsung bermain', score: 1, line: (n) => `Kalian langsung bermain dan kalah berdua. *${n}* tertawa keras. "Setidaknya aku kalah bareng kamu."` },
            { label: 'Pilih game santai', score: 2, line: (n) => `Kamu memilih game coop yang santai. Setelah selesai, *${n}* berkata, "Ternyata yang penting bukan menangnya, ya."` }
        ]
    },
    {
        id: 'makanan',
        prompt: (n) => `Kamu sedang sibuk ketika *${n}* datang membawa sekotak makanan tanpa banyak bicara. Ia meletakkannya di meja. "Jangan lihat aku. Makan dulu."`,
        options: [
            { label: 'Makan sambil ngobrol', score: 2, line: (n) => `Kamu mengajaknya makan bersama. *${n}* awalnya menolak, tapi akhirnya duduk di sebelahmu dan mengambil satu suap.` },
            { label: 'Berhenti kerja dulu', score: 2, line: (n) => `Kamu menutup laptop dan menatapnya. *${n}* sedikit salah tingkah. "Bagus. Aku takut kamu tidak menghargai diri sendiri."` },
            { label: 'Terima sambil lanjut', score: 1, line: (n) => `Kamu berterima kasih lalu lanjut bekerja. *${n}* duduk menunggu tanpa mengganggu, tetapi sesekali melirikmu khawatir.` }
        ]
    },
    {
        id: 'daftar',
        prompt: (n) => `Di antara buku-buku lama, *${n}* menemukan kertas berisi daftar keinginan yang ditulis dengan tulisan tangan. Salah satunya sudah tercoret. "Mau lihat?"`,
        options: [
            { label: 'Baca bersama', score: 2, line: (n) => `Kalian membaca daftar itu bergantian. *${n}* menunjuk satu baris yang belum tercoret. "Yang ini... mau kamu temani?"` },
            { label: 'Biarkan rahasia', score: 1, line: (n) => `Kamu menolak melihat. *${n}* tersenyum. "Dipercaya tanpa harus tahu semuanya itu juga nyaman."` },
            { label: 'Bantu wujudkan satu', score: 2, line: (n) => `Kamu bertanya apa yang paling ingin ia wujudkan. *${n}* menunduk, lalu berkata pelan, "Kalau ada kamu di situ, aku mau."` }
        ]
    },
    {
        id: 'subuh',
        prompt: (n) => `Matahari belum terbit. *${n}* sudah berdiri di depan pintu dengan jaket tebal. "Aku ingin jalan sebelum ramai. Kamu ikut?"`,
        options: [
            { label: 'Ikut jalan pagi', score: 2, line: (n) => `Kalian berjalan di udara dingin. *${n}* menggosokkan tangannya, lalu menyelipkannya ke saku jaketmu tanpa berkata apa-apa.` },
            { label: 'Minta 5 menit lagi', score: 1, line: (n) => `Kamu meminta lima menit lagi. *${n}* menunggu sambil menyeduh minuman hangat untukmu. "Lima menit, ya. Aku hitung."` },
            { label: 'Ajari perengangan', score: 1, line: (n) => `Kamu mengajaknya meregangkan badan dulu. *${n}* menirukan gerakanmu sambil tertawa saat keseleo kecil.` }
        ]
    },
    {
        id: 'hilang',
        prompt: (n) => `*${n}* mondar-mandir mencari sesuatu dengan wajah panik. "Barang kecil kesukaanku hilang. Aku sudah cari di semua tempat..."`,
        options: [
            { label: 'Bantu cari serius', score: 2, line: (n) => `Kamu menyalakan lampu dan mencarinya dengan serius. Saat menemukannya di bawah sofa, *${n}* memelukmu singkat. "Terima kasih. Aku panik banget tadi."` },
            { label: 'Tenangkan dulu', score: 2, line: (n) => `Kamu mengajaknya duduk dan bernapas dulu. Setelah tenang, *${n}* menemukan barang itu sendiri di saku jaketnya dan tertawa malu.` },
            { label: 'Beli yang baru', score: 1, line: (n) => `Kamu menawarkan membelikan yang baru. *${n}* menggeleng. "Bukan karena harganya... tapi karena itu kenangan."` }
        ]
    }
];

function pickChallenge(lastId = '') {
    const pool = CHALLENGES.filter((item) => item.id !== lastId);
    const list = pool.length ? pool : CHALLENGES;
    return list[Math.floor(Math.random() * list.length)];
}

function getChallenge(id) {
    return CHALLENGES.find((item) => item.id === String(id)) || null;
}

module.exports = { CHALLENGES, pickChallenge, getChallenge };
