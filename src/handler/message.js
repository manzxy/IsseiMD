/**
 * ALUR SATU PESAN — handleIncomingMessage():
 *   saring (duplikat / lama / bot sendiri) → baca teks semua jenis pesan → identitas & owner → database →
 *   hook before() → cari command → cek akses (owner, grup, admin, DAFTAR, PREMIUM, limit) → plugin.execute()
 * Semua kalimat penolakan ada di handler/texts.js.
 */
const { jidNormalizedUser } = require('../lib/wa/waCompat');
const config = require('../config');
const db = require('../lib/data/database');
const botSettings = require('../lib/core/botSettings');
const messageStore = require('../lib/core/messageStore');
const { isLid, resolveJid, lidOf, learn } = require('../lib/core/jid');
const { smsg } = require('../lib/wa/serialize');
const { findPlugin, getPluginsByCategory, getHooks, loadPlugins } = require('../lib/bot/pluginLoader');
const { logCommand, logMessage, logError, logInfo, logWarn } = require('../lib/core/logger');
const { button } = require('../lib/wa/rich');
const { msgDedupeCache, getCachedGroupMetadata, commandQueue } = require('../lib/core/jid');
const { numberOf } = require('../lib/core/utils');
const TEXT = require('./texts');
const { extractAllText, extractQuotedInfo, parseCommandAndPrefix, normalizeButtonBody } = require('./parser');
const { isViewOnce, isDownloadableMedia, downloadMedia, sendMedia } = require('../lib/wa/viewOnce');
const { resolveIdentity, participantMatches, needsRegister } = require('./access');
const { onGroupStub } = require('./groupDetect');
const rental = require('../lib/billing/rental');
const accessGate = require('./accessGate');

const sewaHintAt = new Map();


async function handleStatus(sock, m) {
    if (!m.message || m.key.fromMe) return;
    if (botSettings.get(sock).autoReadStatus) {
        try { await sock.readMessages([m.key]); } catch (err) { logWarn('STATUS', `Gagal melihat status: ${err.message}`); }
    }
}

async function handleIncomingMessage(sock, m) {
    try {
        let remote = m?.key?.remoteJid;
        if (!remote) return;

        // PANIC MODE (kill switch dari web panel): semua pesan diabaikan kecuali dari root owner,
        // supaya owner tetap bisa mengendalikan bot lewat WhatsApp saat darurat.
        if (db.data.settings?.panic) {
            const senderJid = m.key.participant || remote;
            const senderNum = numberOf(senderJid);
            const roots = config.ownerNumber.map((v) => String(v).replace(/[^0-9]/g, ''));
            const rootLid = isLid(senderJid) && roots.some((n) => lidOf(`${n}@s.whatsapp.net`) === String(senderJid).replace(/:\d+(?=@)/, ''));
            if (!roots.includes(senderNum) && !rootLid && !m.key.fromMe) return;
        }

        // STATUS: status buatan akun bot sendiri yang berisi perintah (mis. posting ".ping") dijalankan seperti chat ke diri sendiri;
        // balasannya masuk ke chat bot sendiri (status tidak bisa dibalas). Status orang lain → hanya auto-lihat status.
        if (remote === 'status@broadcast') {
            if (!m.key.fromMe || !m.message || config.statusCommand === false) return await handleStatus(sock, m);
            const probe = parseCommandAndPrefix(extractAllText(m).body);
            if (!probe || !findPlugin(probe.command)) return await handleStatus(sock, m);
            remote = sock.getBotJid ? sock.getBotJid() : jidNormalizedUser(sock.user?.id || '');
            m = { ...m, key: { ...m.key, remoteJid: remote } };
        }
        // SALURAN: perintah yang diketik pemilik akun di saluran miliknya dilayani; pesan pengikut saluran diabaikan.
        if (remote.endsWith('@newsletter') && !(m.key.fromMe && config.channelCommand !== false)) return;
        if (!m.message) { if (m.messageStubType && remote.endsWith('@g.us')) await onGroupStub(sock, m); return; }
        // Simpan view-once paling awal (sebelum filter duplikat/pesan lama) agar
        // media asli tetap bisa dibuka walau pesan tiba saat bot baru online.
        if (isViewOnce(m.message)) {
            const ready = isDownloadableMedia(m);
            messageStore.rememberViewOnce(m);
            logInfo('RVO', `view-once ${m.key.id} disimpan (media ${ready ? 'siap' : 'tanpa kunci'})`);
        }
        if (m.key.id && msgDedupeCache.has(m.key.id)) return;
        if (m.key.id) msgDedupeCache.set(m.key.id, true);

        // Abaikan pesan lama (saat bot offline) agar command lama tidak dieksekusi ulang
        const ts = Number(m.messageTimestamp?.toNumber ? m.messageTimestamp.toNumber() : m.messageTimestamp) || 0;
        if (ts && Date.now() / 1000 - ts > config.ignoreOldSeconds) return;
        // Pesan keluar bot sendiri (Baileys mengirimnya balik sebagai event) → jangan diproses sebagai perintah
        if (m.key.fromMe && sock.isOwnSent?.(m.key.id)) return;

        // Baca otomatis (pengaturan .setting autoread)
        if (!m.key.fromMe && botSettings.get(sock).autoRead) sock.readMessages([m.key]).catch(() => {});

        let { body, mtype, unwrapped, kind, data } = extractAllText(m);
        if (kind === 'unknown' || kind === 'protocol' || kind === 'album') return;
        if (kind === 'poll') messageStore.remember(m);          // dibutuhkan untuk membaca suara polling

        const from = remote;
        const isGroup = from.endsWith('@g.us');
        const botJid = sock.getBotJid ? sock.getBotJid() : jidNormalizedUser(sock.user?.id || '');
        const botNumber = numberOf(botJid);
        if (sock.user?.lid && botJid) learn(sock.user.lid, botJid);

        const identity = await resolveIdentity(sock, m, isGroup, botJid);
        const { jid: sender, number: senderNumber } = identity;

        const rootOwners = config.ownerNumber.map((v) => String(v).replace(/[^0-9]/g, ''));
        // Owner dikenali lewat nomor ATAU lewat LID yang sudah dipasangkan dengan nomor owner (nomor pengirim belum terbaca).
        const ownerByLid = Boolean(identity.lid) && rootOwners.some((n) => lidOf(`${n}@s.whatsapp.net`) === identity.lid);
        const isRootOwner = rootOwners.includes(senderNumber) || ownerByLid || (!sock.isJadibot && (m.key.fromMe || senderNumber === botNumber));
        // Di jadibot: owner = nomor yang mengetik .jadibot (bukan akun yang dijadikan bot),
        // kecuali config.jadibot.botAccountIsOwner = true.
        const isOwner = sock.isJadibot
            ? Boolean(isRootOwner || senderNumber === sock.jadibotOwner || (Array.isArray(sock.jadibotAdmins) && sock.jadibotAdmins.includes(senderNumber)) || (config.jadibot.botAccountIsOwner && (m.key.fromMe || senderNumber === botNumber)))
            : Boolean(isRootOwner || m.key.fromMe || senderNumber === botNumber);
        const isSelfMode = sock.isJadibot ? sock.selfMode !== false : config.selfMode;
        if (isSelfMode && !isOwner) return;

        // Klik tombol / pilih list → catat di console (membantu memastikan klik sampai ke bot)
        if (kind === 'buttonreply' || kind === 'listreply') {
            logInfo('TOMBOL', `Klik diterima: "${body}" dari +${senderNumber}${m.key.fromMe ? ' (akun sendiri)' : ''}`);
        }

        const pushname = m.pushName || (m.key.fromMe ? config.ownerName : 'User');
        const botLabel = sock.isJadibot ? `JADIBOT +${sock.jadibotNumber}` : 'MAIN';

        // ── database ──
        const user = db.getUser(senderNumber, { name: m.key.fromMe ? undefined : m.pushName, jid: sender, lid: identity.lid });
        const group = isGroup ? db.getGroup(from) : null;
        db.recordMessage({ user, group });

        if (user?.banned.active && !isOwner) return;
        if (group?.banned.active && !isOwner) return;
        if (db.data.settings.maintenance && !isRootOwner) return;

        const gate = await accessGate.check(sock, m, {
            from, isGroup, body, kind, unwrapped, user, group, identity,
            senderNumber, isOwner, isRootOwner, config
        });
        if (gate?.notice) {
            try { await sock.sendMessage(from, { text: gate.notice }, { quoted: m }); } catch {}
        }
        if (gate?.blocked) {
            if (gate.text) {
                try {
                    if (typeof sock.sendUniversalButton === 'function') {
                        await sock.sendUniversalButton(from, {
                            title: '🔐 AKSES BOT DIKUNCI',
                            body: gate.text,
                            footer: config.footerText
                        }, [button.quick('🔄 Cek Verifikasi', `${config.prefix}verify`)], m);
                    } else {
                        await sock.sendMessage(from, { text: gate.text }, { quoted: m });
                    }
                } catch {
                    try { await sock.sendMessage(from, { text: gate.text }, { quoted: m }); } catch {}
                }
            }
            return;
        }

        // RVO otomatis per grup (default mati). Hanya untuk pesan view-once
        // yang bukan command, supaya handler tetap memproses .rvo manual.
        if (isGroup && group?.settings?.antiviewonce && !m.key.fromMe && isViewOnce(m.message)) {
            const probe = body ? parseCommandAndPrefix(body) : null;
            if (!probe || !findPlugin(probe.command)) {
                const open = (src) => downloadMedia(src)
                    .then((media) => sendMedia(sock, from, media, {
                        caption: `🔓 *RVO otomatis* • ${media.kind === 'voice' ? 'voice note' : media.kind}\nDari: ${pushname || senderNumber}`,
                        quoted: m
                    }))
                    .catch((err) => logWarn('RVO', err?.message || err));
                if (isDownloadableMedia(m)) {
                    open(m);
                } else if (messageStore.isUnavailable(m.key.id)) {
                    // Placeholder tanpa kunci media: minta ulang ke primary lalu tunggu.
                    messageStore.waitForViewOnce(m.key.id, 15000)
                        .then((recovered) => (recovered && isDownloadableMedia(recovered) ? open(recovered) : null))
                        .catch((err) => logWarn('RVO', err?.message || err));
                }
                return;
            }
        }

        const isPremium = db.isPremium(user);
        const isUnlimited = isOwner || isPremium;       // Owner & Premium: limit tak terbatas
        const isRegistered = Boolean(user?.registered);

        logMessage({ pushname, senderNumber, isGroup, groupName: group?.name, mtype, body, botLabel });

        // statistik pesan per jadibot (dashboard panel web)
        if (sock.isJadibot && sock.jadibotNumber) db.recordBotMessage(sock.jadibotNumber, 'in');

        // menu kustom per jadibot (message builder dari panel web)
        if (sock.isJadibot && body) {
            const probeMenu = parseCommandAndPrefix(body);
            if (probeMenu && ['menu', 'help', 'start'].includes(probeMenu.command) && !probeMenu.text) {
                const recMenu = db.data.jadibots?.[sock.jadibotNumber];
                if (recMenu?.menuText) {
                    await sock.sendMessage(from, { text: recMenu.menuText });
                    return;
                }
            }
        }

        // auto-reply per jadibot (diatur dari panel web) — dilewati bila pesan berupa command
        if (sock.isJadibot && !m.key.fromMe && body && !body.startsWith(config.prefix)) {
            const ar = db.data.jadibots?.[sock.jadibotNumber]?.autoReply;
            if (ar?.enabled) {
                const low = String(body).toLowerCase();
                const rule = (ar.rules || []).find((r) => r.key && low.includes(String(r.key).toLowerCase()));
                const replyText = rule ? String(rule.reply || '') : String(ar.fallback || '');
                if (replyText) {
                    await sock.sendMessage(from, { text: replyText });
                    return;
                }
            }
        }

        const quoted = extractQuotedInfo(unwrapped);
        const lidMeta = (g) => getCachedGroupMetadata(sock, g);
        const toJid = (id) => resolveJid(sock, id, { groupJid: isGroup ? from : '', getMetadata: lidMeta });
        if (quoted?.sender && isLid(quoted.sender)) { quoted.senderLid = quoted.sender; quoted.sender = await toJid(quoted.sender); }     // LID → JID
        const ctxInfo = Object.values(unwrapped || {}).find((v) => v && typeof v === 'object' && v.contextInfo)?.contextInfo || {};
        // m.chat, m.sender (JID nomor), m.senderLid, m.quoted, m.mentionedJid, dst. — lihat lib/wa/serialize.js
        await smsg(sock, m, { from, isGroup, botJid, identity, body, mtype, kind, unwrapped, quoted, mentions: ctxInfo.mentionedJid || [], toJid });
        const baseCtx = {
            from, sender, senderNumber, botNumber, pushname, body, mtype, quoted, isGroup, toJid, isOwner, isRootOwner, isSelfMode,
            user, group, db, config, botLabel, senderLid: identity.lid, isPremium, isUnlimited, isRegistered,
            msgKind: kind, msgData: data, texts: TEXT, botSettings,
            // API ramah untuk plugin: kirim/balas/react/download tanpa isi jid & quoted manual
            client: require('../lib/wa/waWrapper').createClient({ sock, from, m, toJid })
        };

        // ── hook before() ──
        for (const p of getHooks('before')) {
            try { if (await p.before(m, { sock, ...baseCtx }) === true) return; } catch (err) { logError(`BEFORE:${p.fileName}`, err); }
        }

        // Klik tombol / pilihan list: prefix disesuaikan dengan prefix chat ini supaya klik tidak hilang.
        const isButtonClick = kind === 'buttonreply' || kind === 'listreply';
        const parsed = parseCommandAndPrefix(isButtonClick ? normalizeButtonBody(body, group?.settings.prefix) : body, group?.settings.prefix);
        if (!parsed) {
            if (isButtonClick) logWarn('TOMBOL', `ID tombol "${String(body).slice(0, 60)}" bukan command (cek button.quick(label, id) di plugin)`);
            return;
        }
        const { usedPrefix, command, args, text } = parsed;
        const plugin = findPlugin(command);
        if (!plugin) return;

        // ── Anti-flood: abaikan pesan super panjang (kemungkinan spam).
        // Kategori ai dikecualikan: prompt panjang memang dibutuhkan (mis. tempel dokumen).
        const maxBodyLength = Number(config.antiSpam?.maxBodyLength) || 10000;
        if (body && body.length > maxBodyLength && !isOwner && plugin.category !== 'ai') return;

        // ── Anti-spam: cooldown per user (bisa diatur; 0 = tanpa jeda) ──
        const cooldownMs = Number(config.antiSpam?.cooldownMs ?? 1500);
        if (!isOwner && cooldownMs > 0) {
            const now = Date.now();
            const cdKey = `_cd:${senderNumber}`;
            const last = msgDedupeCache.get(cdKey);
            if (typeof last === 'number' && now - last < cooldownMs) return;
            msgDedupeCache.set(cdKey, now);
        }

        const queued = commandQueue.push(async () => {
            const startTime = Date.now();
            let status = 'OK';
            let groupMetadata = null;
            let groupName = '';
            let isAdmin = false;
            let isBotAdmin = false;

            if (isGroup) {
                groupMetadata = await getCachedGroupMetadata(sock, from);
                groupName = groupMetadata?.subject || group?.name || 'Grup';
                if (groupMetadata) {
                    db.getGroup(from, { name: groupMetadata.subject, owner: groupMetadata.owner, description: groupMetadata.desc, size: groupMetadata.participants?.length });
                    const me = { number: botNumber, lid: sock.user?.lid };
                    for (const p of groupMetadata.participants || []) {
                        const admin = p.admin === 'admin' || p.admin === 'superadmin';
                        if (!admin) continue;
                        if (participantMatches(p, identity)) isAdmin = true;
                        if (participantMatches(p, me)) isBotAdmin = true;
                    }
                }
            }

            const prefix = usedPrefix || config.prefix;
            const reply = async (teks, opts = {}) => await sock.reply(from, teks, m, opts);
            const deny = async (msg) => { status = 'DITOLAK'; await reply(msg); };
            const denyButton = async (title, bodyText, buttons) => {
                status = 'DITOLAK';
                await sock.sendUniversalButton(from, { title, body: bodyText, footer: config.footerText }, buttons, m);
            };
            let typingShown = false;

            try {
                if (plugin.rootOwner && !isRootOwner) return await deny(TEXT.rootOwnerOnly);
                if (plugin.owner && !isOwner) return await deny(TEXT.ownerOnly);
                if (plugin.group && !isGroup) return await deny(TEXT.groupOnly);
                if (plugin.private && isGroup) return await deny(TEXT.privateOnly);
                if (plugin.admin && !(isAdmin || isOwner)) return await deny(TEXT.adminOnly);
                if (plugin.botAdmin && !isBotAdmin) return await deny(TEXT.botAdminOnly);

                // Sewa grup: grup harus aktif ketika mode enforce dinyalakan.
                if (isGroup && config.sewa?.enabled && config.sewa.enforce && !sock.isJadibot &&
                    !isRootOwner && !isOwner && !plugin.sewaExempt && !rental.isActive(group)) {
                    const last = sewaHintAt.get(from) || 0;
                    if (Date.now() - last > 10 * 60 * 1000) {
                        sewaHintAt.set(from, Date.now());
                        return await denyButton('🏷️ BELUM MENYEWA', TEXT.sewaRequired(prefix), [button.quick('🏷️ Cara Sewa', `${prefix}sewabot`)]);
                    }
                    return;
                }

                // Wajib daftar (plugin `register: true` atau config.register.enforce)
                if (!isOwner && !isRegistered && needsRegister(plugin)) {
                    return await denyButton('🔐 BELUM TERDAFTAR', TEXT.registerRequired(prefix), [button.copy('📋 Salin contoh daftar', `${prefix}daftar ${String(pushname).replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, 20) || 'Nama'}.17`)]);
                }
                // Fitur premium (plugin `premium: true`)
                if (plugin.premium && !isPremium && !isOwner) {
                    return await denyButton(TEXT.premiumTitle, TEXT.premiumBody(plugin.name || command, prefix), [button.quick('⭐ Beli Premium', `${prefix}buyprem`)]);
                }

                if (group?.disabledCommands.includes(command) && !isOwner) return;
                if (group?.settings.mute && !isOwner && !isAdmin) return;
                if (group?.settings.adminOnly && !isOwner && !isAdmin) return;

                // Limit harian (user biasa saja). Biaya: plugin.limit, atau 1 kecuali kategori gratis.
                const cost = plugin.limit !== undefined ? Number(plugin.limit) : (config.limit.freeCategories.includes(plugin.category) ? 0 : 1);
                if (cost > 0 && !isUnlimited && user && user.limit.used + cost > user.limit.max) {
                    status = 'LIMIT';
                    return await sock.sendUniversalButton(from, {
                        title: TEXT.limitTitle,
                        body: TEXT.limitBody(user.limit.used, user.limit.max),
                        footer: config.footerText
                    }, [button.quick('⭐ Beli Premium', `${prefix}buyprem`)], m);
                }

                // "mengetik..." / "merekam suara..." sesuai pengaturan bot
                typingShown = true;
                botSettings.showActivity(sock, from);

                const result = await plugin.execute(sock, m, {
                    ...baseCtx, botNumber, args, text, command, prefix, groupMetadata, groupName, isAdmin, isBotAdmin, reply,
                    getPluginsByCategory, loadPlugins, handleIncomingMessage
                });
                if (cost > 0 && !isUnlimited && user && result !== false) { user.limit.used += cost; db.markDirty(); }     // dipotong hanya bila sukses (plugin return false = tidak dipotong)
                db.recordCommand({ user, group, command: plugin.commands[0] || command });
            } catch (err) {
                status = 'ERROR';
                logError(`PLUGIN:${plugin.category}/${plugin.fileName}`, err);
                // Error upload media ("reading 'attrs'" dll) → sambung ulang otomatis + pesan ramah, bukan stack error
                const mediaErr = require('../lib/wa/connectionGuard').POISON_RE.test(String(err?.message));
                if (mediaErr) sock.reportMediaFailure?.(err);
                try { await sock.reply(from, mediaErr ? TEXT.mediaRecovering : TEXT.commandError(command, err.message), m); } catch {}
            } finally {
                if (typingShown) botSettings.clearActivity(sock, from);
                logCommand({
                    command, prefix, args, pushname, senderNumber, isGroup, groupName, isOwner, botLabel, mtype,
                    execTime: Date.now() - startTime, status, queue: commandQueue.size
                });
            }
        });
        if (!queued) { try { await sock.reply(from, TEXT.busy, m); } catch {} }
    } catch (err) { logError('HANDLER', err); }
}


module.exports = { handleIncomingMessage };
