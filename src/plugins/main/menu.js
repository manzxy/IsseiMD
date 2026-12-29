/**
 * MENU — Clean Modern Premium
 *
 * .menu                 Menu utama
 * .menu <kategori|no>   Menu kategori
 * .menu cari <kata>     Pencarian fitur
 * .allmenu              Semua fitur
 */

const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const config = require('../../config');
const { jadibotSessions } = require('../../lib/bot/jadibotManager');
const { button } = require('../../lib/wa/rich');
const { runtime, getGreeting, formatBytes } = require('../../lib/core/utils');

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 * BASIC HELPERS
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

const meta = (cat) => config.categoryMeta?.[cat] || {
    icon: '📁',
    label: String(cat || 'LAIN').toUpperCase(),
    order: 99
};

const primary = (p) =>
    p?.meta?.primary ||
    (Array.isArray(p?.commands) ? p.commands[0] : '') ||
    '';

const nameOf = (p) =>
    String(p?.name || primary(p) || 'tanpa-nama');

const sortedCategories = (grouped) =>
    Object.keys(grouped || {}).sort((a, b) =>
        meta(a).order - meta(b).order ||
        a.localeCompare(b)
    );

const sortFeatures = (list) =>
    [...(list || [])].sort((a, b) =>
        (a.order || 50) - (b.order || 50) ||
        nameOf(a).localeCompare(nameOf(b))
    );

const featureTotal = (grouped) =>
    Object.values(grouped || {}).reduce(
        (n, list) => n + list.length, 0
    );

const commandTotal = (grouped) =>
    Object.values(grouped || {}).reduce(
        (n, list) => n + list.reduce(
            (x, p) => x + (
                p.meta?.commands?.length ||
                p.commands?.length || 0
            ), 0
        ), 0
    );

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 * HEADER
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function header(ctx) {
    const greet = getGreeting().replace(
        /[^\p{L}\p{N}\s]/gu, ''
    ).trim();

    const now = new Date();
    const timeZone = config.timezone || 'Asia/Jakarta';
    const date = new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone
    }).format(now);
    const time = new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone
    }).format(now);

    return [
        `╭─「 ✦ ${config.botName} 」`,
        '│  Smart WhatsApp Assistant',
        '╰──────────────────',
        '',
        `👋 ${greet}, *${ctx.pushname || 'User'}*`,
        `🗓️ ${date}  ·  🕒 ${time} WIB`
    ].join('\n');
}

function frame(title, lines) {
    return [
        `╭─「 ${title} 」`,
        ...lines.map(line => `│ ${line}`),
        '╰──────────────────'
    ].join('\n');
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 * BOT INFORMATION
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function infoBlock(ctx, grouped) {
    const u = ctx.user;
    const mem = process.memoryUsage();

    const max = Number(u?.limit?.max);
    const used = Number(u?.limit?.used) || 0;

    const sisa =
        ctx.isUnlimited ||
        !Number.isFinite(max) ||
        max <= 0
            ? '∞ Unlimited'
            : `${Math.max(0, max - used)} / ${max}`;

    const botInfo = [
        '╭─「 🤖 INFORMASI BOT 」',
        `│ ◦ Mode       : ${ctx.isSelfMode ? 'Self' : 'Public'}`,
        `│ ◦ Prefix     : ${config.multiPrefix ? config.prefixes.join(' ') : config.prefix}`,
        `│ ◦ Runtime    : ${runtime(process.uptime())}`,
        `│ ◦ Jadibot    : ${jadibotSessions.size} aktif`,
        `│ ◦ RAM        : ${formatBytes(mem.rss)} / ${formatBytes(os.totalmem())}`,
        `│ ◦ Plugin     : ${featureTotal(grouped)}`,
        `│ ◦ Command    : ${commandTotal(grouped)}`,
        '╰──────────────────'
    ];

    if (!u) return botInfo.join('\n');

    const userInfo = [
        '',
        '╭─「 👤 INFORMASI AKUN 」',
        `│ ◦ Nama       : ${ctx.pushname || 'User'}`,
        `│ ◦ Status     : ${ctx.isRootOwner ? 'Root Owner' : ctx.isOwner ? 'Owner' : ctx.isPremium ? 'Premium' : 'User'}`,
        `│ ◦ Registrasi : ${u.registered ? 'Terdaftar' : 'Belum'}`,
        `│ ◦ Gender     : ${u.gender === 'male' ? 'Laki-laki' : u.gender === 'female' ? 'Perempuan' : 'Belum diisi'}`,
        `│ ◦ Level      : ${u.level || 0}`,
        `│ ◦ Experience : ${u.exp || 0} XP`,
        `│ ◦ Limit      : ${sisa}`,
        `│ ◦ Saldo      : Rp${Number(u.money || 0).toLocaleString('id-ID')}`,
        '╰──────────────────'
    ];

    return [...botInfo, ...userInfo].join('\n');
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 * ACCESS & LIMIT
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

const limitCost = (p) =>
    p.limit !== undefined
        ? Number(p.limit)
        : (
            config.limit?.freeCategories?.includes(
                p.meta?.category || p.category
            ) ? 0 : 1
        );

function marksOf(p) {
    const marks = [];
    const cost = limitCost(p);

    if (!p.rootOwner && !p.owner && !p.premium && cost > 0) {
        marks.push(`Ⓛ${cost}`);
    }

    if (p.premium) marks.push('Ⓟ');
    if (p.owner || p.rootOwner) marks.push('Ⓞ');
    if (p.register) marks.push('Ⓡ');

    return marks.length ? ` ${marks.join(' ')}` : '';
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 * VISIBLE PLUGINS
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function visibleGrouped(ctx, grouped) {
    const out = {};

    for (const [cat, list] of Object.entries(grouped || {})) {
        const shown = list.filter((p) =>
            !(p.rootOwner && !ctx.isRootOwner) &&
            !(
                (p.owner || p.category === 'owner') &&
                !ctx.isOwner
            )
        );

        if (shown.length) out[cat] = shown;
    }

    return out;
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 * CATEGORY MENU
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function categoryBlock(cat, list, prefix) {
    const m = meta(cat);
    const items = sortFeatures(list);
    const cmds = items.reduce((n, p) => n + (p.meta?.commands?.length || p.commands?.length || 0), 0);

    const rows = items.map((p, i) =>
        `│  ${String(i + 1).padStart(2, '0')}. ${prefix}${primary(p)}${marksOf(p)}`
    );

    return [
        '',
        `╭─「 ${m.icon || '📁'} *${m.label}* 」`,
        `│  ${items.length} fitur  ·  ${cmds} command`,
        '├──────────────────',
        ...rows,
        '╰──────────────────'
    ].join('\n');
}

const legend = () => [
    '╭─「 KETERANGAN 」',
    '│ Ⓛ Limit  · Ⓟ Premium',
    '│ Ⓞ Owner  · Ⓡ Registrasi',
    '╰──────────────────'
].join('\n');

const footer = () => `✦ ${config.footerText} ✦`;

let menuImageCache;
try {
    const localImage = path.join(__dirname, '..', '..', '..', 'assets', 'issei-thumb.png');
    menuImageCache = fs.existsSync(localImage) ? fs.readFileSync(localImage) : null;
} catch { menuImageCache = null; }
function loadMenuImage() {
    return menuImageCache;
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 * ALL MENU
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function buildAllMenu(ctx, grouped) {
    const parts = [
        header(ctx),
        '',
        infoBlock(ctx, grouped),
        '',
        '✧ *DAFTAR SELURUH FITUR*'
    ];

    for (const cat of sortedCategories(grouped)) {
        parts.push(
            categoryBlock(cat, grouped[cat], ctx.prefix)
        );
    }

    parts.push('');
    parts.push(legend());

    return parts.join('\n');
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 * SINGLE CATEGORY
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function buildCategoryMenu(ctx, cat, grouped) {
    return [
        header(ctx),
        categoryBlock(cat, grouped[cat], ctx.prefix),
        '',
        legend()
    ].join('\n');
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 * SEARCH SYSTEM
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function searchHits(grouped, keyword) {
    const needle = String(keyword || '').toLowerCase().trim();

    if (!needle) return [];

    const hits = [];

    for (const [cat, list] of Object.entries(grouped || {})) {
        for (const p of list) {
            const cmds = p.meta?.commands || p.commands || [];
            let score = 0;

            if (cmds.some(c =>
                String(c).toLowerCase() === needle
            )) {
                score = 5;
            } else if (cmds.some(c =>
                String(c).toLowerCase().startsWith(needle)
            )) {
                score = 4;
            } else if (
                nameOf(p).toLowerCase().includes(needle)
            ) {
                score = 3;
            } else if (
                String(p.description || '').toLowerCase().includes(needle)
            ) {
                score = 2;
            } else if (
                String(cat).toLowerCase().includes(needle)
            ) {
                score = 1;
            }

            if (score) hits.push({ plugin: p, cat, score });
        }
    }

    return hits.sort((a, b) =>
        b.score - a.score ||
        nameOf(a.plugin).localeCompare(nameOf(b.plugin))
    );
}

function paginate(items, page, size) {
    const total = Math.max(1, Math.ceil(items.length / size));
    const asked = Number.parseInt(page, 10);

    const now = Math.min(
        Math.max(1, Number.isFinite(asked) ? asked : 1),
        total
    );

    return {
        slice: items.slice((now - 1) * size, now * size),
        page: now,
        total
    };
}

function buildSearchMenu(ctx, grouped, keyword, page) {
    const hits = searchHits(grouped, keyword);

    if (!hits.length) {
        return [
            header(ctx),
            '',
            '✧ *HASIL PENCARIAN*',
            '',
            `Tidak ditemukan hasil untuk *${keyword}*.`,
            'Coba gunakan kata kunci lainnya.',
            '',
            `_Gunakan ${ctx.prefix}menu untuk kembali._`
        ].join('\n');
    }

    const { slice, page: now, total } = paginate(
        hits,
        page,
        Number(config.menu?.perPage) || 10
    );

    const rows = slice.map(({ plugin, cat }, i) =>
        [
            `│ ${String(i + 1).padStart(2, '0')}. ${ctx.prefix}${primary(plugin)}${marksOf(plugin)}`,
            `│     ↳ ${meta(cat).icon} ${meta(cat).label}`
        ].join('\n')
    );

    if (total > 1) {
        rows.push(
            '│',
            `│ 📄 Halaman ${now}/${total}`,
            `│ ➜ ${ctx.prefix}menu cari ${keyword} ${now < total ? now + 1 : 1}`
        );
    }

    return [
        header(ctx),
        '',
        `✧ *HASIL PENCARIAN · ${hits.length} FITUR*`,
        `⌕ Kata kunci: *${keyword}*`,
        '',
        ...rows,
        '',
        legend()
    ].join('\n');
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 * MAIN MENU
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function buildMainMenu(ctx, grouped) {
    const p = ctx.prefix;
    const totalKategori = Object.keys(grouped).length;
    const totalFitur = featureTotal(grouped);
    const totalCommand = commandTotal(grouped);
    const prefixList = config.multiPrefix ? config.prefixes.join(' ') : config.prefix;

    return [
        header(ctx),
        '',
        '✨ *SOROTAN FITUR*',
        `◦ \`${p}rp\` — Roleplay Center`,
        `◦ \`${p}kencan\` — Kencan interaktif`,
        `◦ \`${p}obrol\` — Ngobrol AI / waifu`,
        `◦ \`${p}typography\` — Video Typography`,
        `◦ \`${p}wink\` — AI UHD / HD`,
        '',
        '📊 *RINGKASAN*',
        `◦ Kategori : *${totalKategori}*`,
        `◦ Fitur    : *${totalFitur}*`,
        `◦ Command  : *${totalCommand}*`,
        `◦ Prefix   : \`${prefixList}\``,
        '',
        '⚡ *AKSES CEPAT*',
        `◦ \`${p}menu cari <kata>\` — cari fitur`,
        `◦ \`${p}allmenu\` — semua fitur`,
        `◦ \`${p}ping\` — cek status bot`,
        '',
        '_Semua kategori ada di tombol *Menu IsseiMD* di bawah._',
        `© ${config.botName}`
    ].join('\n');
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 * CATEGORY LIST + BOT INFORMATION
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

function buildSections(ctx, grouped) {
    const p = ctx.prefix;
    const categories = sortedCategories(grouped).map((cat) => {
        const list = grouped[cat];
        const cmds = list.reduce((n, plugin) => n + (plugin.meta?.commands?.length || plugin.commands?.length || 0), 0);
        return {
            title: `${meta(cat).icon || '📁'} ${meta(cat).label}`,
            description: `${list.length} fitur • ${cmds} command`,
            id: `${p}menu ${cat}`
        };
    });

    const catSections = [];
    if (categories.length) {
        catSections.push({ title: '📚 KATEGORI UTAMA', rows: categories.slice(0, 8) });
        if (categories.length > 8) catSections.push({ title: '🧩 KATEGORI LAINNYA', rows: categories.slice(8) });
    }

    return [
        button.list(
            '✨ Menu IsseiMD',
            [
                {
                    title: '✦ FITUR UNGGULAN',
                    rows: [
                        { title: '💞 Roleplay Center', description: 'Waifu/husbu, harem, kencan, quest', id: `${p}rp` },
                        { title: '🎬 Typography Video', description: '1–10 foto jadi video aesthetic', id: `${p}typography` },
                        { title: '🎨 Wink AI', description: 'AI UHD/HD foto & video', id: `${p}wink` },
                        { title: '🧠 Ngobrol AI', description: 'Chat bebas dengan waifu/husbu', id: `${p}obrol` }
                    ]
                },
                ...catSections,
                {
                    title: '🤖 BOT & AKUN',
                    rows: [
                        { title: '📖 Semua Menu', description: `Lihat seluruh ${featureTotal(grouped)} fitur`, id: `${p}allmenu` },
                        { title: '🏓 Ping', description: 'Cek kecepatan & status bot', id: `${p}ping` },
                        { title: '⏱️ Runtime', description: 'Lihat uptime bot & VPS', id: `${p}runtime` },
                        { title: '👤 Profil', description: 'Kartu profil & statistikmu', id: `${p}profile` },
                        { title: '🪪 Cek SN', description: 'Lihat & salin SN pendaftaran', id: `${p}ceksn` },
                        { title: '👑 Owner', description: 'Informasi pemilik bot', id: `${p}owner` }
                    ]
                }
            ]
        )
    ];
}

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 * EXPORT
 * ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

module.exports = {
    name: 'Menu',

    command: [
        'menu',
        'help',
        'start',
        'allmenu',
        'menuall',
        'fullmenu',
        'semuamenu'
    ],

    category: 'main',
    order: 1,

    description: 'Menampilkan menu utama dan seluruh daftar fitur bot',

    usage: '.menu [kategori|nomor|cari <kata>] • .allmenu',

    async execute(sock, m, ctx) {
        const { from, command, args, prefix } = ctx;

        const grouped = visibleGrouped(
            ctx,
            ctx.getPluginsByCategory()
        );

        const arg = String(args[0] || '').toLowerCase();

        const pakaiTombol =
            config.menu?.useButtons !== false &&
            typeof sock.sendUniversalButton === 'function';

        let menuImage = loadMenuImage();
        if (!menuImage) menuImage = config.menu?.imageUrl || config.thumbnailUrl || null;

        /* SEND MESSAGE */

        const send = async (body, btns, textBody = body) => {
            try {
                if (sock.mediaOk && !sock.mediaOk()) {
                    throw new Error('media sedang pulih');
                }

                if (pakaiTombol) {
                    return await sock.sendUniversalButton(from, {
                        body,
                        footer: config.footerText,
                        image: menuImage || undefined,
                        native:
                            Boolean(menuImage) ||
                            config.button?.listMode !== 'legacy'
                    }, btns, m);
                }

                if (!menuImage) {
                    return await sock.reply(
                        from,
                        textBody + '\n\n' + footer(),
                        m
                    );
                }

                return await sock.sendMessage(from, {
                    image: Buffer.isBuffer(menuImage) ? menuImage : { url: menuImage },
                    caption: textBody + '\n\n' + footer()
                }, { quoted: m });

            } catch (err) {
                sock.reportMediaFailure?.(err);

                return await sock.reply(
                    from,
                    textBody + '\n\n' + footer(),
                    m
                );
            }
        };

        /* ALL MENU */

        const semua =
            [
                'allmenu',
                'menuall',
                'fullmenu',
                'semuamenu'
            ].includes(command) ||
            (
                ['menu', 'help', 'start'].includes(command) &&
                ['all', 'menuall'].includes(arg)
            );

        if (semua) {
            return await send(
                buildAllMenu(ctx, grouped),
                buildSections(ctx, grouped)
            );
        }

        /* BOT INFO */

        if (arg === 'info') {
            return await send(
                infoBlock(ctx, grouped),
                [
                    button.quick(
                        '🏠 Menu Utama',
                        `${prefix}menu`
                    )
                ]
            );
        }

        /* SEARCH */

        if (['cari', 'search', 'find', '?'].includes(arg)) {
            const parts = [...(args || [])].slice(1);
            let halaman = 1;

            if (
                parts.length > 1 &&
                /^\d+$/.test(parts[parts.length - 1])
            ) {
                halaman = Number(parts.pop());
            }

            const keyword = parts.join(' ').trim();

            if (!keyword) {
                return await sock.reply(
                    from,
                    [
                        '╭─「 🔎 PENCARIAN FITUR 」',
                        '│',
                        '│ Masukkan nama perintah atau',
                        '│ kata dari deskripsi fitur.',
                        '│',
                        `│ Contoh: ${prefix}menu cari video`,
                        '╰──────────────────'
                    ].join('\n'),
                    m
                );
            }

            return await send(
                buildSearchMenu(
                    ctx,
                    grouped,
                    keyword,
                    halaman
                ),
                [
                    button.quick(
                        '🏠 Menu Utama',
                        `${prefix}menu`
                    ),
                    button.quick(
                        '📚 Semua Menu',
                        `${prefix}allmenu`
                    )
                ]
            );
        }

        /* CATEGORY */

        let kategori = grouped[arg] ? arg : null;

        if (!kategori && /^\d+$/.test(arg)) {
            const daftar = sortedCategories(grouped);
            const i = Number.parseInt(arg, 10) - 1;

            if (i >= 0 && i < daftar.length) {
                kategori = daftar[i];
            }
        }

        if (kategori) {
            return await send(
                buildCategoryMenu(ctx, kategori, grouped),
                [
                    button.quick(
                        '🏠 Menu Utama',
                        `${prefix}menu`
                    ),
                    button.quick(
                        '📚 Semua Menu',
                        `${prefix}allmenu`
                    )
                ]
            );
        }

        /* UNKNOWN CATEGORY */

        if (arg) {
            return await sock.reply(
                from,
                [
                    '❌ Kategori tidak ditemukan.',
                    '',
                    `Tersedia: ${sortedCategories(grouped).join(', ')}`
                ].join('\n'),
                m
            );
        }

        /* MAIN MENU */

        const main = buildMainMenu(ctx, grouped);

        return await send(
            main,
            buildSections(ctx, grouped)
        );
    }
};
