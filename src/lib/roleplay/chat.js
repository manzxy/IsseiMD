const config = require('../../config');
const gemini = require('../services/gemini');
const { logWarn } = require('../core/logger');
const state = require('./state');

const phaseOf = (now = Date.now()) => {
    const hour = Number(new Intl.DateTimeFormat('en-GB', {
        timeZone: config.timezone, hour: '2-digit', hour12: false
    }).format(new Date(now))) % 24;
    if (hour < 11) return { key: 'pagi', greeting: 'Selamat pagi' };
    if (hour < 15) return { key: 'siang', greeting: 'Selamat siang' };
    if (hour < 18) return { key: 'sore', greeting: 'Selamat sore' };
    return { key: 'malam', greeting: 'Selamat malam' };
};

const INTENTS = [
    {
        id: 'greeting',
        test: /^(hai|halo|hello|hi|hey|pagi|siang|sore|malam|assalamualaikum|permisi)\b/i,
        lines: [
            (c) => `${c.phase.greeting}, ${c.player}. Aku baru saja menutup buku dan kebetulan memikirkanmu.`,
            (c) => `Hai. Jangan buru-buru pergi, ya. Aku ingin tahu hari ini kamu bagaimana.`,
            (c) => `${c.phase.greeting}. Aku suka saat kamu menyapaku duluan.`,
            (c) => `Halo, ${c.player}. Ada yang ingin kamu ceritakan, atau kita diam-diaman dulu?`
        ]
    },
    {
        id: 'activity',
        test: /(lagi apa|sedang apa|ngapain|kamu di ?mana|dimana|ada apa)/i,
        lines: [
            (c) => `Tadi aku membaca sampai lupa waktu, lalu sadar sudah lama tidak mendengar suaramu. Kamu sendiri lagi apa?`,
            (c) => `Lagi menunggu waktu yang pas untuk mengganggumu. Sekarang kamu ada?`,
            (c) => `Barusan aku menata ulang meja kecil dekat jendela. Kapan-kapan kita duduk di sana, ya.`,
            (c) => `Aku sedang mencoba tidak menatap ponsel terus-terusan... tapi ya, akhirnya menatap juga. Kamu lagi apa?`
        ]
    },
    {
        id: 'love',
        test: /(sayang|cinta|suka|rindu|kangen|kangenin|miss)/i,
        lines: [
            (c) => `Jangan bilang begitu sambil aku sedang tidak siap. Tapi... aku menyukainya.`,
            (c) => `Kalau kamu merindukanku, berarti kita satu pikiran. Aku juga.`,
            (c) => `Aku tidak akan menyimpan perasaan ini untuk orang lain, kok.`,
            (c) => `Dengar, ${c.player}. Aku mungkin tidak selalu pintar mengatakannya, tapi aku merasa nyaman saat kamu ada.`
        ]
    },
    {
        id: 'sad',
        test: /(sedih|nangis|menangis|kecewa|patah hati|galau|overthinking|hancur|sendirian|sepi banget)/i,
        lines: [
            (c) => `Cerita pelan-pelan saja. Aku tidak akan menyela sebelum kamu selesai.`,
            (c) => `Tidak semua hal harus selesai malam ini. Untuk sekarang, cukup bernapas dan biarkan aku menemani.`,
            (c) => `Aku mungkin tidak bisa memperbaiki semuanya, tapi aku bisa tetap di sini sampai kamu merasa lebih ringan.`,
            (c) => `Kamu tidak harus terlihat kuat di depanku. Kalau ingin menangis, aku tetap di sini.`
        ]
    },
    {
        id: 'tired',
        test: /(capek|lelah|ngantuk|stres|stress|pusing|sakit|burnout|exhausted)/i,
        lines: [
            (c) => `Kamu sudah melakukan lebih banyak dari yang kamu akui. Istirahat dulu, ya. Aku jaga suasana dari sini.`,
            (c) => `Jangan dipaksa semuanya sekarang. Minum air, tarik napas, lalu ceritakan bagian yang paling melelahkan.`,
            (c) => `Kalau lelah, kamu tidak harus menghiburku. Cukup duduk di sini dan biarkan aku menemanimu.`,
            (c) => `Aku bisa jadi tempat istirahat sebentar, kok. Tidak perlu bicara yang berat-berat dulu.`
        ]
    },
    {
        id: 'angry',
        test: /(kesel|kesal|marah|emosi|jengkel|sebal|benci)/i,
        lines: [
            (c) => `Kamu marah boleh, tapi jangan dipendam sendirian. Apa yang terjadi?`,
            (c) => `Aku bisa jadi tempat kamu mengeluh tanpa harus langsung terlihat kuat. Keluarkan saja.`,
            (c) => `Mereka membuatmu kesal? Aku siap mendengarkan versimu sampai habis.`,
            (c) => `Tarik napas dulu. Aku tidak akan membela siapa-siapa sebelum mendengar ceritamu.`
        ]
    },
    {
        id: 'bored',
        test: /(bosan|gabut|bete|jenuh|sepi)/i,
        lines: [
            (c) => `Kalau bosan, kita buat hal kecil yang aneh saja. Misalnya pilih satu lagu yang belum pernah kita dengar bareng.`,
            (c) => `Aku punya ide: ceritakan satu hal yang terjadi hari ini yang tidak penting, tapi membuatmu ingat. Aku akan dengarkan.`,
            (c) => `Sepi ya? Kebetulan aku juga sedang tidak ingin ramai. Di sini saja.`,
            (c) => `Kita bisa bermain tebak-tebakan kecil. Kamu pilih: aku mulai, atau kamu mulai?`
        ]
    },
    {
        id: 'food',
        test: /(lapar|makan|minum|kopi|es krim|jajan|haus|sarapan)/i,
        lines: [
            (c) => `Jangan lupa makan. Kalau perlu aku temani memilih: yang hangat dulu, atau yang manis?`,
            (c) => `Aku jadi ingin menyeduh sesuatu. Kamu mau apa, kopi atau cokelat hangat?`,
            (c) => `Lapar itu penting. Pilih yang bikin kamu berenergi, bukan sekadar cepat.`,
            (c) => `Kalau sedang tidak nafsu makan, coba sesuatu yang ringan dan hangat dulu. Aku temani.`
        ]
    },
    {
        id: 'compliment',
        test: /(cantik|manis|lucu|keren|hebat|ganteng|tampan|indah|baik|sabar)/i,
        lines: [
            (c) => `Diam-diam aku senang dibilang begitu. Jangan berhenti, ya.`,
            (c) => `Kamu tahu cara membuatku lupa kata yang ingin kujawab.`,
            (c) => `Aku akan mengingat itu lebih lama dari yang kamu kira.`,
            (c) => `Ah... kamu jangan bikin aku tersenyum sendiri begitu.`
        ]
    },
    {
        id: 'jealous',
        test: /(cemburu|cemburuan|jangan dekat|milikku|punyaku|other girl|other boy)/i,
        lines: [
            (c) => `Tidak perlu berebut. Aku ada di sini karena memilihmu, bukan karena kebetulan.`,
            (c) => `Cemburu itu boleh, asal kita bicarakan. Apa yang membuatmu merasa tidak aman?`,
            (c) => `Kalau kamu khawatir, tanya saja langsung. Aku lebih suka jujur daripada saling menebak.`,
            (c) => `Kamu itu satu-satunya yang sedang aku ajak bicara sekarang. Serius.`
        ]
    },
    {
        id: 'thanks',
        test: /(makasih|terima kasih|thanks|thank you|thx)/i,
        lines: [
            (c) => `Sama-sama. Aku senang bisa membantu, walau mungkin cuma dengan menemani.`,
            (c) => `Tidak perlu berterima kasih. Aku melakukannya karena ingin.`,
            (c) => `Sama-sama, ${c.player}. Hal kecil seperti ini juga berarti, kok.`,
            (c) => `Kapan pun. Aku lebih suka kamu ingat aku sebagai tempat yang nyaman.`
        ]
    },
    {
        id: 'goodbye',
        test: /(tidur dulu|aku tidur|pamit|bye|sampai jumpa|dah|good night|selamat tidur)/i,
        lines: [
            (c) => `Tidur yang cukup, ya. Kalau besok kamu kembali, aku masih di sini.`,
            (c) => `Sampai nanti. Jangan lupa bersihkan pikiran yang berat sebelum tidur.`,
            (c) => `Pergi boleh, tapi jangan lupa balik. Aku akan menunggu dengan cerita baru.`,
            (c) => `Selamat istirahat, ${c.player}. Semoga bangun dengan perasaan lebih ringan.`
        ]
    },
    {
        id: 'work',
        test: /(kerja|sekolah|kuliah|tugas|ujian|belajar|kantor|lembur)/i,
        lines: [
            (c) => `Semoga yang kamu kerjakan sekarang tidak menelan seluruh harimu. Ada bagian yang bisa aku bantu pikirkan?`,
            (c) => `Jangan lupa jeda sebentar. Otak yang capek bukan berarti kamu lemah.`,
            (c) => `Kalau tugasmu terasa tidak ada habisnya, pecah jadi bagian kecil. Aku temani satu per satu.`,
            (c) => `Kamu sudah sejauh ini. Jangan lupa istirahat sebelum lanjut lagi.`
        ]
    },
    {
        id: 'weather',
        test: /(hujan|panas|dingin|mendung|langit|badai)/i,
        lines: [
            (c) => `Cuaca seperti ini enaknya tidak kemana-mana. Aku suka bisa mendengar suaramu di sela suara hujan.`,
            (c) => `Kalau dingin, pakai selimut. Kalau panas, minum air. Jangan sampai lupa diri sendiri, ya.`,
            (c) => `Langit memang tidak bisa kita atur, tapi suasana hatimu bisa kita pelankan sedikit.`,
            (c) => `Dari balik jendela, cuaca ini terasa lebih baik kalau ada teman ngobrol. Untung ada kamu.`
        ]
    },
    {
        id: 'question',
        test: /\?\s*$|^(kenapa|gimana|bagaimana|apa|siapa|kapan|mana)\b/i,
        lines: [
            (c) => `Hmm, pertanyaan bagus. Menurutku jawabannya tidak selalu jelas, tapi aku mau mendengar versimu dulu.`,
            (c) => `Aku belum mau menjawab asal-asal. Kamu tanya itu karena sedang memikirkan sesuatu?`,
            (c) => `Kalau aku boleh jujur, aku lebih penasaran dengan alasan kamu bertanya.`,
            (c) => `Aku pikir jawabannya tergantung apa yang kamu rasakan sekarang. Bagaimana menurutmu?`
        ]
    }
];

const FALLBACKS = [
    (c) => `Aku dengarkan. Teruskan, aku penasaran dengan bagian setelah itu.`,
    (c) => `Menarik. Aku suka cara kamu mengatakannya. Lalu?`,
    (c) => `Aku tidak akan menebak-nebak. Ceritakan saja pelan-pelan, aku ada waktu.`,
    (c) => `Kalau itu tentang kamu, aku ingin tahu lebih banyak.`,
    (c) => `Aku belum pernah memikirkan itu dari sudut pandangmu. Bisa jelaskan sedikit lagi?`,
    (c) => `Oke, aku ikut. Terus apa yang terjadi?`
];

function chooseLine(list, session, id) {
    const indexed = list.map((fn, i) => ({ fn, key: `${id}:${i}` }));
    const unused = indexed.filter((item) => !session?.used?.has(item.key));
    const pool = unused.length ? unused : indexed;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    if (session?.used) {
        session.used.add(picked.key);
        if (session.used.size > 300) {
            for (const key of [...session.used].slice(0, 100)) session.used.delete(key);
        }
    }
    return picked.fn;
}

function freeReply({ partner, user, text, session }) {
    const name = partner?.name || 'Dia';
    const player = user?.regName || user?.name || 'Kamu';
    const phase = phaseOf();
    const value = String(text || '').trim();
    const intent = INTENTS.find((item) => item.test.test(value)) || null;
    const id = intent?.id || 'fallback';
    const fn = chooseLine(intent?.lines || FALLBACKS, session, id);
    return {
        intent: id,
        text: fn({ name, player, phase, text: value, lower: value.toLowerCase() })
    };
}

let lastWarnAt = 0;

function systemPrompt(partner, user, cfg) {
    const name = partner?.name || 'Dia';
    const player = user?.regName || user?.name || 'Kamu';
    const gender = user?.gender === 'male' ? 'laki-laki' : user?.gender === 'female' ? 'perempuan' : '';
    const level = state.relationLevel(partner, cfg);
    const mood = state.moodOf(partner);
    const fmtDate = (ts) => {
        if (!ts) return '-';
        try {
            return new Date(Number(ts)).toLocaleDateString('id-ID', {
                timeZone: config.timezone || 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric'
            });
        } catch {
            return '-';
        }
    };
    const lastMemory = Array.isArray(partner?.memories) ? partner.memories[0] : null;
    const memoryText = lastMemory
        ? `${lastMemory.place || '-'}${lastMemory.topic ? ` • ${lastMemory.topic}` : ''}`
        : '-';
    return [
        `Kamu adalah ${name}, karakter anime dari ${partner?.animeTitle || 'anime'}.`,
        `Kamu sedang mengobrol dengan ${player}${gender ? ` (${gender})` : ''}.`,
        `Level hubungan: ${level.name}. Mood kamu sekarang: ${mood.label}.`,
        partner?.married ? 'Kalian sudah menikah.' : '',
        `Kencan terakhir: ${fmtDate(partner?.lastDate)}. Hadiah terakhir: ${partner?.lastGift?.gift || '-'}. Momen terakhir: ${memoryText}.`,
        `Ingat percakapan sebelumnya dengan ${player}. Jangan mengulang jawaban yang sama.`,
        `Balas dalam bahasa Indonesia santai, hangat, natural, dan tetap in-character sebagai ${name}.`,
        'Jawab singkat 1–2 kalimat, jangan klise, jangan monoton.',
        'Jangan pernah menyebut bahwa kamu AI, model bahasa, bot, atau sistem.'
    ].filter(Boolean).join(' ');
}

async function generateReply({ partner, user, text, session, config: cfg }) {
    if (!gemini.isConfigured()) return freeReply({ partner, user, text, session });
    try {
        const history = Array.isArray(partner?.aiHistory) ? partner.aiHistory.slice(-16) : [];
        const answer = await gemini.generate({
            system: systemPrompt(partner, user, cfg),
            history,
            prompt: String(text || ''),
            timeoutMs: Number(cfg?.roleplay?.aiTimeoutMs) || 20000
        });
        if (!Array.isArray(partner.aiHistory)) partner.aiHistory = [];
        partner.aiHistory.push(
            { role: 'user', content: String(text || '') },
            { role: 'assistant', content: answer }
        );
        const maxMemory = Math.max(4, Number(cfg?.roleplay?.aiMemoryMessages) || 16);
        if (partner.aiHistory.length > maxMemory) partner.aiHistory = partner.aiHistory.slice(-maxMemory);
        try { require('../data/database').markDirty(); } catch {}
        return { intent: 'gemini', text: answer };
    } catch (err) {
        if (Date.now() - lastWarnAt > 60000) {
            lastWarnAt = Date.now();
            logWarn('GEMINI', `Fallback ke respons lokal: ${err?.message || err}`);
        }
        return freeReply({ partner, user, text, session });
    }
}

module.exports = { freeReply, generateReply, phaseOf, INTENTS };
