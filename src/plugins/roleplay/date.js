const state = require('../../lib/roleplay/state');
const { runtime } = require('../../lib/core/utils');
const { addExp, fmt } = require('../../lib/data/economy');
const { button } = require('../../lib/wa/rich');
const { getSceneImage } = require('../../lib/roleplay/sceneImage');
const { generateReply } = require('../../lib/roleplay/chat');
const quest = require('../../lib/roleplay/quest');

const SESSION_MS = 6 * 60 * 1000;
const MAX_FREE_CHAT_BONUS = 2;
const sessions = new Map();

const PLACES = [
    {
        label: 'Pantai saat senja',
        pinQuery: 'romantic beach sunset couple aesthetic',
        place: 'pantai saat senja',
        intro: (name) => `Angin laut menerbangkan rambut *${name}*. Ia menatap garis cakrawala, lalu tersenyum ke arahmu. "Aku suka suara ombaknya. Tenang, ya?"`,
        scene: (name) => `Kamu dan *${name}* menyusuri bibir pantai. Sesekali kakinya menyenggol pasir basah, dan tawanya pecah bersama angin.`
    },
    {
        label: 'Kafe kecil',
        pinQuery: 'cozy cafe date aesthetic couple',
        place: 'kafe kecil yang nyaman',
        intro: (name) => `Lampu hangat kafe memantul di mata *${name}*. Ia memilih kursi dekat jendela, lalu mendorong menu ke arahmu. "Pilih yang manis, ya. Hari ini terasa spesial."`,
        scene: (name) => `Kamu dan *${name}* berbagi satu meja kecil. Aroma kopi bercampur tawa pelan yang membuat waktu terasa lebih lambat.`
    },
    {
        label: 'Taman kota',
        pinQuery: 'city park sunset couple aesthetic',
        place: 'taman kota',
        intro: (name) => `Daun-daun bergesekan saat *${name}* berjalan di sampingmu. Ia menunjuk bangku kosong di bawah pohon. "Di sini saja? Aku ingin mendengar ceritamu."`,
        scene: (name) => `Kalian duduk berdua di bangku taman. *${name}* menggambar pola di tanah dengan ujung sepatunya sambil mendengarkan setiap kata darimu.`
    },
    {
        label: 'Ferris wheel',
        pinQuery: 'ferris wheel night date aesthetic',
        place: 'bianglala yang berputar pelan',
        intro: (name) => `Kabut tipis menyelimuti kota di bawah sana. *${name}* merekatkan dahi ke kaca, lalu menoleh. "Dari sini semuanya kelihatan kecil, ya. Kecuali kamu."`,
        scene: (name) => `Kalian duduk berdampingan di kabin bianglala. Saat lampu kota menyala satu per satu, *${name}* diam-diam bersandar di bahumu.`
    },
    {
        label: 'Perpustakaan tua',
        pinQuery: 'old library aesthetic books',
        place: 'sudut perpustakaan tua',
        intro: (name) => `Bau kertas lama menyambut kalian. *${name}* menarik satu buku dari rak, lalu berbisik, "Kita cari cerita yang belum pernah kamu baca, bagaimana?"`,
        scene: (name) => `Kamu dan *${name}* duduk di meja panjang dengan tumpukan buku. Setiap kali kamu menemukan kalimat bagus, ia mendekat untuk membacanya bersamamu.`
    },
    {
        label: 'Festival malam',
        pinQuery: 'night lantern festival couple aesthetic',
        place: 'festival lampu malam',
        intro: (name) => `Lampu-lampu warna-warni jatuh di wajah *${name}*. Ia menoleh ke arahmu sambil menunjuk kerumunan. "Ayo ke sana. Aku ingin lihat semuanya bersamamu."`,
        scene: (name) => `Kalian menyusuri festival sambil berbagi camilan. Di tengah riuh suara, *${name}* justru berkata pelan, "Aku bisa mendengar suaramu dengan jelas."`
    }
];

const TOPICS = [
    {
        label: 'Masa kecilnya',
        topic: 'masa kecil',
        line: (name) => `Kamu bertanya tentang masa kecil *${name}*. Ia tertawa mengingat hal-hal kecil, lalu berkata, "Aneh, ya... baru sekarang aku merasa aman menceritakan ini padamu."`
    },
    {
        label: 'Mimpi & masa depan',
        topic: 'mimpi dan masa depan',
        line: (name) => `*${name}* bercerita tentang impian yang jarang ia ucapkan keras-keras. "Kalau ada kamu di dalamnya, rasanya jadi lebih masuk akal."`
    },
    {
        label: 'Hal kecil favorit',
        topic: 'hal-hal kecil yang disukai',
        line: (name) => `Kamu membiarkan *${name}* bercerita tentang hal-hal kecil yang membuatnya bahagia. "Perhatian yang seperti ini... kamu mencatatnya, ya?"`
    },
    {
        label: 'Musik favorit',
        topic: 'musik favorit',
        line: (name) => `*${name}* menyebut satu lagu, lalu mengalunkan penggalannya pelan-pelan. "Lagu itu terasa berbeda kalau dinyanyikan di depan orang yang tepat."`
    },
    {
        label: 'Tempat impian',
        topic: 'tempat impian',
        line: (name) => `*${name}* bercerita tentang tempat yang ingin ia kunjungi. "Kita pergi bersama suatu hari nanti, ya? Aku ingin mengingatnya denganmu."`
    }
];

const ACTIVITIES = [
    {
        label: 'Dengarkan ceritanya',
        activity: 'mendengarkan cerita',
        score: 2,
        line: (name) => `Kamu menatap *${name}* dan benar-benar mendengarkan. Ia bercerita tentang hal-hal kecil yang jarang ia bagikan. Diam-diam, bahunya bergeser lebih dekat ke arahmu.`
    },
    {
        label: 'Godain ringan',
        activity: 'saling menggoda',
        score: 1,
        line: (name) => `Kamu melempar godaan ringan. *${name}* pura-pura kesal, tetapi sudut bibirnya terangkat. "Kamu itu, ya," katanya sambil menahan tawa.`
    },
    {
        label: 'Nikmati hening',
        activity: 'menikmati keheningan',
        score: 1,
        line: (name) => `Kalian membiarkan hening mengisi jeda. Tidak canggung, justru terasa nyaman. *${name}* melirikmu, lalu tersenyum kecil seperti menyimpan rahasia.`
    },
    {
        label: 'Tebak-tebakan',
        activity: 'bermain tebak-tebakan',
        score: 2,
        line: (name) => `Kamu mengajak *${name}* bermain tebak-tebakan. Jawabannya meleset jauh, dan ia tertawa sampai harus menutup mulut dengan tangan. "Aku jarang selucu ini," katanya terengah.`
    },
    {
        label: 'Tanya pendapatnya',
        activity: 'bertukar pendapat',
        score: 2,
        line: (name) => `Kamu bertanya pendapat *${name}* tentang hal yang sepele. Ia menjawab panjang lebar, lalu tersenyum. "Kamu benar-benar mendengarkan. Itu berarti banyak."`
    }
];

const MOMENTS = [
    {
        label: 'Genggam tangannya',
        moment: 'menggenggam tangan',
        score: 2,
        line: (name) => `Perlahan kamu menggenggam tangan *${name}*. Tubuhnya sempat menegang, lalu rileks. "Jangan dilepas dulu," bisiknya hampir tak terdengar.`
    },
    {
        label: 'Tatap matanya',
        moment: 'saling menatap',
        score: 1,
        line: (name) => `Kamu menatap *${name}* tanpa buru-buru berkata apa pun. Ia balas menatap, lalu tertawa pelan. "Aneh. Aku jadi tidak ingin pulang."`
    },
    {
        label: 'Puji dengan tulus',
        moment: 'memberi pujian tulus',
        score: 2,
        line: (name) => `Kamu mengatakan hal yang paling kamu kagumi dari *${name}*. Pipinya memerah. "Aku tidak biasa mendengar itu..." ujarnya, tetapi matanya berbinar.`
    },
    {
        label: 'Ingat hal kecilnya',
        moment: 'mengingat hal kecil',
        score: 2,
        line: (name) => `Kamu menyebut satu hal kecil yang pernah diceritakan *${name}*. Ia terkejut, lalu tersenyum lebar. "Kamu ingat? Aku... tidak menyangka."`
    },
    {
        label: 'Bercanda bersama',
        moment: 'bercanda bersama',
        score: 1,
        line: (name) => `Kamu melempar lelucon konyol. *${name}* menutup wajah dengan kedua tangan, tetapi tawanya tetap lolos di sela jari.`
    }
];

const CLOSINGS = [
    {
        label: 'Pelukan singkat',
        closing: 'pelukan singkat',
        score: 2,
        line: (name) => `Kamu membuka tangan lebih dulu. *${name}* maju satu langkah dan memelukmu erat. "Terima kasih sudah malam ini," bisiknya di dekat telingamu.`
    },
    {
        label: 'Janji bertemu lagi',
        closing: 'janji bertemu lagi',
        score: 2,
        line: (name) => `Kamu berkata ingin mengulanginya. *${name}* mengangguk cepat. "Besok pun boleh. Asal kamu yang datang."`
    },
    {
        label: 'Ucapkan terima kasih',
        closing: 'mengucapkan terima kasih',
        score: 1,
        line: (name) => `Kamu berterima kasih untuk malam ini. *${name}* tersenyum. "Aku yang seharusnya berterima kasih. Kamu membuat semuanya terasa baru."`
    },
    {
        label: 'Senyum terakhir',
        closing: 'tersenyum sebelum berpisah',
        score: 1,
        line: (name) => `Kamu tersenyum tanpa berkata apa pun. *${name}* membalas dengan senyum yang lama sekali bertahan. "Sampai nanti, ya."`
    },
    {
        label: 'Pesan kecil',
        closing: 'menuliskan pesan kecil',
        score: 2,
        line: (name) => `Kamu menulis pesan singkat di kertas kecil dan memberikannya. *${name}* membacanya dua kali, lalu menyimpannya hati-hati. "Aku simpan selamanya."`
    }
];

function pickThree(list) {
    const pool = [...list];
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 3);
}

const keyOf = (ctx) => `${ctx.botNumber || ctx.sock?.user?.id || ''}:${ctx.from || ''}:${ctx.senderNumber || ''}`;
const expired = (session) => !session || Date.now() - session.startedAt > SESSION_MS;
const isCommand = (body) => /^[.!\/#~]/.test(String(body || '').trim());

function stageOptions(session) {
    if (session.step === 1) return session.picks.place;
    if (session.step === 2) return session.picks.topic;
    if (session.step === 3) return session.picks.activity;
    if (session.step === 4) return session.picks.moment;
    return session.picks.closing;
}

function menuFor(session, prefix) {
    return stageOptions(session).map((item, i) => button.quick(`${i + 1}. ${item.label}`, `${prefix}${session.cmd} ${i + 1}`));
}

function promptFor(session, partner, label) {
    const name = partner.name;
    const place = session.chosen.place || session.picks.place[0];
    const topic = session.chosen.topic;
    const activity = session.chosen.activity;
    const moment = session.chosen.moment;
    let body = '';

    if (session.step === 1) {
        body = `Malam ini *${name}* bersedia menemanimu. Ia menatapmu penuh harap.\n\n*${name}:* "Mau ke mana kita malam ini?"`;
    } else if (session.step === 2) {
        const intro = session.sceneIntroSent ? '' : `${place.intro(name)}\n\n`;
        body = `${intro}*${name}:* "Sebelum lanjut... aku penasaran. Apa yang ingin kamu bicarakan denganku?"`;
    } else if (session.step === 3) {
        body = `${topic.line(name)}\n\n*${name}:* "Lalu... kita ngapain sekarang?"`;
    } else if (session.step === 4) {
        body = `${activity.line(name)}\n\nSuasana mulai lengang. *${name}* menoleh pelan ke arahmu. "Boleh aku minta satu hal kecil?"`;
    } else {
        body = `${moment.line(name)}\n\nMatahari mulai turun. *${name}* menoleh ke arahmu. "Sebelum pulang... boleh lakukan sesuatu dulu?"`;
    }

    return {
        title: `💞 KENCAN ${label} • ${session.step}/5`,
        body: `${body}\n\n💬 _Ketik balasan bebas untuk ngobrol dengan ${name}, atau pilih tombol di bawah._`
    };
}

function buttonLabel(btn) {
    try {
        const params = JSON.parse(btn?.buttonParamsJson || '{}');
        return params.display_text || params.id || '-';
    } catch {
        return '-';
    }
}

async function sendPrompt(sock, m, ctx, session, partner, label) {
    const prompt = promptFor(session, partner, label);
    const buttons = menuFor(session, ctx.prefix);
    try {
        return await sock.sendUniversalButton(ctx.from, {
            title: prompt.title,
            body: prompt.body,
            footer: ctx.config.footerText
        }, buttons, m);
    } catch {
        const lines = buttons.map((b, i) => `• ${buttonLabel(b)} → \`${ctx.prefix}${session.cmd} ${i + 1}\``).join('\n');
        return await ctx.reply(`*${prompt.title}*\n\n${prompt.body}\n\n${lines}`);
    }
}

function chemistryOf(score) {
    if (score >= 5) return '💞 *Chemistry sempurna*';
    if (score >= 3) return '💗 *Chemistry hangat*';
    return '💓 *Chemistry manis*';
}

function remember(partner, memory) {
    if (!Array.isArray(partner.memories)) partner.memories = [];
    partner.memories.unshift(memory);
    if (partner.memories.length > 10) partner.memories.length = 10;
}

async function finishDate(sock, m, ctx, { session, partner, playerName, label, emoji, cfg, db, user, cmd }) {
    const place = session.chosen.place || session.picks.place[0];
    const topic = session.chosen.topic || session.picks.topic[0];
    const activity = session.chosen.activity || session.picks.activity[0];
    const moment = session.chosen.moment || session.picks.moment[0];
    const closing = session.chosen.closing || session.picks.closing[0];
    const before = state.trustOf(partner, ctx.config);
    const moodBefore = state.moodOf(partner);
    const moodBonus = ['kangen', 'bosan', 'ngambek'].includes(moodBefore.key) ? 1 : 0;
    const gain = (session.score >= 5 ? 3 : session.score >= 3 ? 2 : 1) + moodBonus;
    const after = Math.min(cfg.maxTrust, before + gain);
    const now = Date.now();

    partner.trust = after;
    partner.lastDate = now;
    state.touchMood(partner, now);
    remember(partner, {
        at: now,
        place: place.place,
        topic: topic.topic,
        activity: activity.activity,
        moment: moment.moment,
        closing: closing.closing,
        score: session.score,
        line: closing.line(partner.name)
    });
    const exp = 12 + session.score * 4;
    const coins = 120 + session.score * 60;
    user.money = Number(user.money) || 0;
    user.money += coins;
    const up = addExp(user, exp);
    db.markDirty();
    const questResult = quest.record(user, partner, 'date', ctx.config);
    const finalTrust = state.trustOf(partner, ctx.config);

    const body =
        `🌙 *KENCAN ${label} SELESAI*\n` +
        `━━━━━━━━━━━━━━\n\n` +
        `${place.scene(partner.name)}\n\n` +
        `${topic.line(partner.name)}\n\n` +
        `${activity.line(partner.name)}\n\n` +
        `${moment.line(partner.name)}\n\n` +
        `${closing.line(partner.name)}\n\n` +
        `${chemistryOf(session.score)}\n` +
        `💭 Mood       : ${moodBefore.emoji} ${moodBefore.label} → 😊 Senang${moodBonus ? ' (+1 trust)' : ''}\n` +
        `💞 Trust      : ${before} → ${finalTrust}/${cfg.maxTrust}${finalTrust >= cfg.maxTrust ? ' (maksimal)' : ''}\n` +
        `✨ Exp        : +${fmt(exp)}${up ? ` • naik ${up} level` : ''}\n` +
        `💵 Rupiah     : +Rp${fmt(coins)}\n` +
        `📸 Kenangan   : tersimpan untuk *${partner.name}*` +
        (questResult.reward ? `\n\n${quest.rewardText(questResult.reward)}` : '') + `\n\n` +
        `_${playerName}, kencan ini akan diingat oleh ${partner.name}._`;

    const buttons = [
        button.quick('📸 Album Kenangan', `${ctx.prefix}kenangan`),
        button.quick(`🌙 ${label} Lagi`, `${ctx.prefix}${cmd}`)
    ];

    try {
        return await sock.sendUniversalButton(ctx.from, {
            title: `${emoji} KENCAN SELESAI`,
            body,
            footer: ctx.config.footerText,
            image: partner.image
        }, buttons, m);
    } catch {
        return await ctx.reply(body);
    }
}

module.exports = {
    name: 'Kencan Roleplay',
    command: ['kencan', 'datewaifu', 'kencani', 'datehusbu'],
    category: 'roleplay',
    description: 'Ajak waifu/husbu berkencan interaktif 5 tahap dengan gambar Pinterest, bisa ngobrol bebas, dan simpan kenangannya',
    usage: '.kencan [nomor|nama] • .kencani [nomor|nama] • .kencan batal',
    limit: 0,
    async before(m, ctx) {
        if (!ctx?.user || !ctx?.from) return;
        const body = String(ctx.body || '').trim();
        if (!body || isCommand(body)) return;

        const key = keyOf(ctx);
        const session = sessions.get(key);
        if (!session) return;
        if (expired(session) || !state.settings(ctx.config).enabled) {
            sessions.delete(key);
            return;
        }

        if (state.slotForUser(ctx.user) !== session.slot) {
            sessions.delete(key);
            return;
        }
        const partner = state.partnersOf(ctx.user, session.slot)
            .find((item) => String(item.id) === String(session.partnerId));
        if (!partner) return;

        let bonus = 0;
        if (session.freeChatBonus < MAX_FREE_CHAT_BONUS) {
            session.freeChatBonus++;
            session.score++;
            bonus = 1;
        }
        sessions.set(key, session);

        const chatResult = await generateReply({ partner, user: ctx.user, text: body, session, config: ctx.config });
        const text = `${chatResult.text}${bonus ? '\n\n_💗 Chemistry +1 karena kamu merespons dengan baik._' : ''}`;
        try {
            if (ctx.client?.reply) await ctx.client.reply(text);
            else await ctx.sock.sendMessage(ctx.from, { text }, { quoted: m });
        } catch {
        }
        return true;
    },
    async execute(sock, m, ctx) {
        const { command, prefix, user, pushname, config, db, reply, args } = ctx;
        const cfg = state.settings(config);
        if (!cfg.enabled) return await reply('🚫 Fitur roleplay sedang dinonaktifkan.');
        if (!user) return await reply('❌ Data user tidak tersedia.');

        const cmd = String(command || '').toLowerCase();
        const explicitHusbu = cmd === 'kencani' || cmd === 'datehusbu';
        const slot = cmd === 'kencan' ? state.slotForUser(user) : explicitHusbu ? 'husbu' : 'waifu';
        const key = keyOf(ctx);
        let current = sessions.get(key);
        const rawArg = String(args[0] || '').trim().toLowerCase();

        if (['batal', 'stop', 'keluar', 'tutup'].includes(rawArg)) {
            if (!current) return await reply('🌙 Tidak ada sesi kencan yang sedang berjalan.');
            sessions.delete(key);
            return await reply(`🌙 Sesi kencan dibatalkan.\nMulai lagi: *${prefix}${cmd}*`);
        }

        const genderAccess = state.slotAccessError(user, slot, prefix);
        if (genderAccess) return await reply(genderAccess);
        const isHusbu = slot === 'husbu';
        const label = isHusbu ? 'HUSBU' : 'WAIFU';
        const emoji = isHusbu ? '💙' : '💘';
        const listCommand = isHusbu ? 'husbulist' : 'waifulist';
        const partners = state.partnersOf(user, slot);
        const maxPartners = state.maxPartners(user, config, ctx.isOwner);

        if (!partners.length) {
            return await reply(
                `${emoji} Kamu belum memiliki ${label.toLowerCase()} untuk diajak kencan.\n\n` +
                `Lamar dulu: *${prefix}${isHusbu ? 'lamarhusbu' : 'lamarwaifu'} <nama|#id>*\n` +
                `Lihat katalog: *${prefix}${listCommand}*`
            );
        }

        const active = current && !expired(current) ? current : null;
        let partner = null;
        if (active) {
            partner = partners.find((item) => String(item.id) === String(active.partnerId));
            if (!partner) {
                sessions.delete(key);
                return await reply(`🌙 Pasangan pada sesi kencanmu sudah tidak ada.\nMulai lagi: *${prefix}${cmd}*`);
            }
        } else {
            if (partners.length === 1) {
                partner = partners[0];
            } else {
                if (!rawArg) {
                    const lines = partners.map((item, i) => `${i + 1}. *${item.name}* (♥${state.trustOf(item, config)})`).join('\n');
                    return await reply(
                        `${emoji} *PILIH ${label}* (${partners.length}/${maxPartners})\n` +
                        `━━━━━━━━━━━━━━\n\n${lines}\n\n` +
                        `Ajak kencan: *${prefix}${cmd} <nomor|nama>*\n` +
                        `Lihat kartu: *${prefix}${isHusbu ? 'husbuku' : 'waifuku'} <nomor|nama>*`
                    );
                }
                partner = state.findPartner(user, slot, rawArg);
                if (!partner) {
                    const lines = partners.map((item, i) => `${i + 1}. *${item.name}* (♥${state.trustOf(item, config)})`).join('\n');
                    return await reply(
                        `❌ Pasangan _"${rawArg}"_ tidak ditemukan di daftar ${label.toLowerCase()}mu.\n\n` +
                        `${lines}\n\n` +
                        `Ajak kencan: *${prefix}${cmd} <nomor|nama>*`
                    );
                }
            }
        }

        const mismatch = state.partnerGenderMismatch(partner, slot);
        if (mismatch) {
            state.removePartner(user, slot, partner.id);
            db.markDirty();
            sessions.delete(key);
            return await reply(`💔 *${partner.name}* dilepas karena data gendernya sudah diperbaiki dan tidak sesuai dengan ${label.toLowerCase()}mu.\nCari karakter baru: *${prefix}${listCommand}*`);
        }

        const minimum = Math.min(10, cfg.maxTrust);
        const trust = state.trustOf(partner, config);
        if (trust < minimum) {
            state.removePartner(user, slot, partner.id);
            db.markDirty();
            sessions.delete(key);
            return await reply(`💔 *${partner.name}* memutuskan hubungan karena kepercayaan di bawah ${minimum}.`);
        }

        const choice = Number(rawArg);

        if (active) {
            if (!Number.isInteger(choice) || choice < 1 || choice > 3) {
                return await sendPrompt(sock, m, ctx, active, partner, label);
            }
            current = active;

            const picked = stageOptions(current)[choice - 1];
            if (current.step === 1) {
                current.chosen.place = picked;
                const scene = await getSceneImage(picked.pinQuery);
                if (scene?.buffer) {
                    try {
                        await sock.sendMessage(ctx.from, {
                            image: scene.buffer,
                            caption: `📍 *${picked.label}*\n\n${picked.intro(partner.name)}`
                        }, { quoted: m });
                        current.sceneIntroSent = true;
                    } catch {
                    }
                }
            } else if (current.step === 2) current.chosen.topic = picked;
            else if (current.step === 3) {
                current.chosen.activity = picked;
                current.score += picked.score;
            } else if (current.step === 4) {
                current.chosen.moment = picked;
                current.score += picked.score;
            } else {
                current.chosen.closing = picked;
                current.score += picked.score;
                sessions.delete(key);
                return await finishDate(sock, m, ctx, { session: current, partner, playerName: user.regName || pushname || user.name || 'Kamu', label, emoji, cfg, db, user, cmd });
            }

            current.step++;
            sessions.set(key, current);
            return await sendPrompt(sock, m, ctx, current, partner, label);
        }

        if (current) sessions.delete(key);

        const now = Date.now();
        const cooldown = cfg.dateCooldownMs;
        const lastDate = Number(partner.lastDate) || 0;
        const remaining = lastDate + cooldown - now;
        if (cooldown > 0 && remaining > 0 && lastDate > 0) {
            return await reply(`⏳ Kamu baru saja berkencan dengan *${partner.name}*.\nTunggu *${runtime(Math.ceil(remaining / 1000))}* lagi untuk kencan berikutnya.`);
        }

        const session = {
            cmd,
            slot,
            step: 1,
            score: 0,
            freeChatBonus: 0,
            used: new Set(),
            history: [],
            startedAt: now,
            partnerId: String(partner.id),
            picks: {
                place: pickThree(PLACES),
                topic: pickThree(TOPICS),
                activity: pickThree(ACTIVITIES),
                moment: pickThree(MOMENTS),
                closing: pickThree(CLOSINGS)
            },
            chosen: { place: null, topic: null, activity: null, moment: null, closing: null }
        };
        sessions.set(key, session);
        return await sendPrompt(sock, m, ctx, session, partner, label);
    }
};
