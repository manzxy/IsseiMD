/**
 * TEBAK GAMBAR — game tebak gambar dari arsip level resmi Tebak Gambar.
 *
 * Sumber soal: src/lib/services/tebakgambar.mjs (scraper gist, ESM).
 *   - Level reguler 1..N: 19 soal biasa + 1 boss "raja" per level.
 *   - Gambar PNG didekripsi di memori, lalu dikirim ke chat.
 *
 * Perintah:
 *   .tebakgambar [level] / .tg [level]  → mulai satu soal
 *   .hint / .tg hint                   → buka satu huruf (maks 3x)
 *   .nyerah / .tg nyerah               → menyerah, jawaban ditampilkan
 *   .tg help                           → menu bantuan + tips
 *
 * Hadiah benar: limit dikembalikan + rupiah + exp (boss lebih besar).
 * Jawaban dicocokkan longgar: huruf kecil, spasi & tanda baca diabaikan.
 */
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { fmt, addExp } = require('../../lib/data/economy');
const { logWarn } = require('../../lib/core/logger');

const LIB_PATH = path.join(__dirname, '..', '..', 'lib', 'services', 'tebakgambar.mjs');
let libPromise = null;
const loadLib = () => (libPromise ||= import(pathToFileURL(LIB_PATH).href));

const ROUND_MS = 90 * 1000;
const MAX_HINTS = 3;
const pending = new Map();      // key chat → soal yang sedang aktif

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
const isCommand = (body) => /^[.!\/#~]/.test(String(body || '').trim());
const chatKey = (ctx) => `${ctx.botNumber || ctx.sock?.user?.id || ''}:${ctx.from || ''}`;
const isSub = (value, list) => list.includes(String(value || '').toLowerCase());

function rewardOf(isBoss) {
    return isBoss
        ? { limit: 10, money: 2000, exp: 50 }
        : { limit: 3, money: 500, exp: 20 };
}

/* ───────────────────────── tampilan ───────────────────────── */

function frame(title, lines) {
    return [
        `╭─❖「 ${title} 」❖`,
        ...lines.map((line) => (line === '' ? '┃' : `┃ ${line}`)),
        '╰─◆──────────────'
    ].join('\n');
}

function helpText(prefix) {
    return frame('🎮 TEBAK GAMBAR', [
        '',
        '◈ *MULAI*',
        `  • \`${prefix}tg\` → soal acak`,
        `  • \`${prefix}tg 12\` → level 12`,
        '',
        '◈ *SAAT BERMAIN*',
        `  • \`${prefix}hint\` → buka 1 huruf (maks ${MAX_HINTS}x)`,
        `  • \`${prefix}nyerah\` → menyerah & lihat jawaban`,
        '  • Jawab langsung tanpa prefix, mis. _jambu batu_',
        '',
        '◈ *HADIAH*',
        '  • Biasa : +3 limit • +Rp500 • +20 exp',
        '  • 👑 Raja : +10 limit • +Rp2.000 • +50 exp',
        '',
        '◈ *TIPS*',
        '  • Spasi, huruf besar, dan tanda baca diabaikan.',
        '  • Salah 3x otomatis dapat pola jawaban.',
        '  • Hint terbatas — pakai saat benar-benar buntu.',
        '  • Waktu 90 detik per soal, jawab sebelum habis.',
        '  • Soal diambil dari arsip resmi Tebak Gambar.',
        '  • Boss 👑 ada di akhir tiap level, hadiahnya besar.'
    ]);
}

const masked = (state) => [...state.answer]
    .map((ch, i) => (!/[a-z0-9]/i.test(ch) || state.revealed.has(i) ? ch : '•'))
    .join('');

const seconds = (ms) => `${Math.max(0, Math.round(ms / 1000))}s`;

/* ───────────────────────── logika soal ───────────────────────── */

function clearRound(state) {
    if (!state) return;
    if (state.timer) clearTimeout(state.timer);
    if (pending.get(state.key) === state) pending.delete(state.key);
}

async function startRound(sock, m, ctx, levelArg) {
    const { reply, prefix, from } = ctx;
    const active = pending.get(chatKey(ctx));
    if (active) return reply(`Masih ada soal aktif di chat ini.\nJawab dulu, atau ketik *${prefix}nyerah* untuk menyerah.`);

    await reply('⏳ Mengambil soal Tebak Gambar...');
    const tg = await loadLib();
    const catalog = await tg.getRegularLevelsCatalog();
    const maxLevel = Math.max(1, Number(catalog.totalLevels) || 1);

    let level = parseInt(levelArg, 10);
    if (!Number.isFinite(level) || level < 1 || level > maxLevel) level = 1 + Math.floor(Math.random() * maxLevel);

    const data = await tg.getRegularLevel(level, { includeImages: true });
    const pool = (data.questions || []).filter((q) => q?.answer && q?.imageBuffer?.length);
    if (!pool.length) throw new Error(`Level ${level} tidak punya soal bergambar.`);

    const q = pool[Math.floor(Math.random() * pool.length)];
    const isBoss = Boolean(q.isBoss);
    const reward = rewardOf(isBoss);
    const key = chatKey(ctx);
    const state = {
        key, sock, from,
        answer: q.answer,
        answerNorm: norm(q.answer),
        level, number: q.number, isBoss,
        tries: 0,
        hintCount: 0,
        revealed: new Set(),
        startedAt: Date.now(),
        expiresAt: Date.now() + ROUND_MS,
        timer: null,
    };
    pending.set(key, state);
    state.timer = setTimeout(async () => {
        if (pending.get(key) !== state) return;
        pending.delete(key);
        try {
            await sock.sendMessage(from, {
                text: frame('⏰ WAKTU HABIS', [
                    `Jawaban: *${state.answer}*`,
                    `Level ${state.level} • Soal ${state.number}`,
                    '',
                    `Mulai lagi: \`${prefix}tebakgambar\``
                ])
            });
        } catch {}
    }, ROUND_MS);

    const caption = frame('🎮 TEBAK GAMBAR', [
        `📚 Level ${level} • Soal ${q.number}${isBoss ? ' • 👑 RAJA' : ''}`,
        `⏱️ ${ROUND_MS / 1000} detik • 🎁 +${reward.limit} limit & +Rp${fmt(reward.money)}`,
        '',
        'Ketik jawabanmu langsung (tanpa prefix).',
        `Buntu? \`${prefix}hint\` • \`${prefix}nyerah\``
    ]);

    try {
        await sock.sendMessage(from, { image: q.imageBuffer, caption }, { quoted: m });
    } catch (err) {
        clearRound(state);
        throw err;
    }
}

async function sendHint(ctx) {
    const state = pending.get(chatKey(ctx));
    if (!state) return ctx.reply(`Tidak ada soal aktif.\nMulai: \`${ctx.prefix}tebakgambar\``);
    if (state.hintCount >= MAX_HINTS) return ctx.reply(`💡 Hint sudah dipakai ${MAX_HINTS}x. Jawab langsung atau \`${ctx.prefix}nyerah\`.`);

    const hidden = [...state.answer]
        .map((ch, i) => (/[a-z0-9]/i.test(ch) && !state.revealed.has(i) ? i : -1))
        .filter((i) => i >= 0);
    if (!hidden.length) return ctx.reply('💡 Semua huruf sudah terbuka. Tinggal ketik jawabannya.');

    const pick = hidden[Math.floor(Math.random() * hidden.length)];
    state.revealed.add(pick);
    state.hintCount++;

    return ctx.reply(frame(`💡 HINT ${state.hintCount}/${MAX_HINTS}`, [
        `Pola: \`${masked(state)}\``,
        `Sisa ${hidden.length - 1} huruf tersembunyi.`,
        '',
        'Ketik jawaban lengkap tanpa prefix.'
    ]));
}

async function surrender(ctx) {
    const state = pending.get(chatKey(ctx));
    if (!state) return ctx.reply(`Tidak ada soal aktif.\nMulai: \`${ctx.prefix}tebakgambar\``);
    clearRound(state);
    return ctx.reply(frame('🏳️ MENYERAH', [
        `Jawaban: *${state.answer}*`,
        `Level ${state.level} • Soal ${state.number}${state.isBoss ? ' • 👑 RAJA' : ''}`,
        '',
        `Soal berikutnya: \`${ctx.prefix}tebakgambar\``
    ]));
}

/* ───────────────────────── plugin ───────────────────────── */

module.exports = {
    name: 'Tebak Gambar',
    command: ['tebakgambar', 'tg', 'nyerah', 'hint'],
    category: 'game',
    description: 'Tebak gambar dari arsip level Tebak Gambar; menang dapat limit + rupiah',
    usage: '.tebakgambar [level] • .hint • .nyerah • .tg help',
    limit: 0,

    async execute(sock, m, ctx) {
        const { command, args, text, reply, prefix } = ctx;
        const sub = String(args[0] || '').toLowerCase();

        if (isSub(command, ['hint']) || (isSub(command, ['tg', 'tebakgambar']) && isSub(sub, ['hint', 'petunjuk', 'clue']))) {
            return sendHint(ctx);
        }
        if (isSub(command, ['nyerah']) || (isSub(command, ['tg', 'tebakgambar']) && isSub(sub, ['nyerah', 'skip', 'stop', 'surrender']))) {
            return surrender(ctx);
        }
        if (isSub(command, ['tg', 'tebakgambar']) && isSub(sub, ['help', 'bantuan', '?', 'tips', 'menu', 'panduan'])) {
            return reply(helpText(prefix));
        }

        try {
            const levelArg = args.find((a) => /^\d+$/.test(a)) || text;
            await startRound(sock, m, ctx, levelArg);
        } catch (err) {
            logWarn('TEBAKGAMBAR', err?.message || err);
            return reply(`❌ *Gagal mengambil soal:* ${err.message}\nCoba lagi sebentar.`);
        }
    },

    /** Tangkap jawaban: pesan biasa di chat yang punya soal aktif. */
    async before(m, ctx) {
        if (m?.key?.fromMe) return;                // abaikan pesan bot sendiri
        const state = pending.get(chatKey(ctx));
        if (!state) return;
        // Hook before() tidak menerima helper reply; pakai client / sock.
        const send = (text) => ctx.client
            ? ctx.client.reply(text)
            : ctx.sock.sendMessage(ctx.from, { text }, { quoted: m });

        const body = String(ctx.body || '').trim();
        if (!body || isCommand(body)) return;      // biarkan command/hook lain berjalan

        if (Date.now() > state.expiresAt) {
            clearRound(state);
            await send(frame('⏰ WAKTU HABIS', [`Jawaban: *${state.answer}*`, `Level ${state.level} • Soal ${state.number}`]));
            return true;
        }

        if (norm(body) !== state.answerNorm) {
            state.tries++;
            if (state.tries % 3 === 0) {
                const prefix = ctx.config?.prefix || '.';
                await send(`❌ Belum tepat (${state.tries}x).\nPola: \`${masked(state)}\`\nButuh bantuan? \`${prefix}hint\``);
            }
            return false;
        }

        clearRound(state);
        const reward = rewardOf(state.isBoss);
        const user = ctx.user;
        if (user) {
            user.limit.used = Math.max(0, Number(user.limit?.used || 0) - reward.limit);
            user.money = Number(user.money || 0) + reward.money;
        }
        const up = user ? addExp(user, reward.exp) : 0;
        ctx.db?.markDirty?.();

        await send(frame('✅ BENAR', [
            `Jawaban: *${state.answer}*`,
            `Level ${state.level} • Soal ${state.number}${state.isBoss ? ' • 👑 RAJA' : ''} • ⏱️ ${seconds(Date.now() - state.startedAt)}`,
            '',
            `🎁 +${reward.limit} limit • +Rp${fmt(reward.money)} • +${reward.exp} exp`,
            user ? `💰 Saldo: Rp${fmt(user.money)} • Limit: ${user.limit.used}/${user.limit.max}` : '',
            up ? `⬆️ Naik ke level ${user.level}!` : ''
        ]));
        return true;
    }
};
