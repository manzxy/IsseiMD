const { button } = require('../wa/rich');
const { fmt } = require('../data/economy');

function clip(value, max) {
    const text = String(value ?? '');
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function isMediaDown(sock) {
    return Boolean(typeof sock?.mediaOk === 'function' && !sock.mediaOk());
}

function ownerLabel(character, claimed, senderNumber) {
    const owner = claimed?.get(String(character.id));
    if (!owner) return '';
    return String(owner.number) === String(senderNumber) ? ' • milikmu' : ' • sudah diambil';
}

function genderTag(character) {
    return character?.gender === 'female' ? '♀' : character?.gender === 'male' ? '♂' : '•';
}

function genderLabel(character) {
    return character?.gender === 'female' ? 'Female' : character?.gender === 'male' ? 'Male' : 'Belum diketahui';
}

function lines(items, { claimed = new Map(), senderNumber = '', start = 1 } = {}) {
    return items.map((character, index) => {
        const name = clip(character.name, 24);
        const anime = clip(character.animeTitle || '-', 26);
        return `${start + index}. ${genderTag(character)} ${name} (#${character.id}) — ${anime} • ⭐ ${fmt(character.favorites)}${ownerLabel(character, claimed, senderNumber)}`;
    }).join('\n');
}

function rows(items, { claimCommand, claimed = new Map(), senderNumber = '', extraRows = [] }) {
    return [
        ...items.map((character) => ({
            title: `${genderTag(character)} ${character.name}`,
            description: `${clip(character.animeTitle || '-', 32)} • ⭐ ${fmt(character.favorites)}${ownerLabel(character, claimed, senderNumber)}`,
            id: `${claimCommand} #${character.id}`
        })),
        ...extraRows
    ];
}

async function sendCard(sock, m, reply, { image, caption }) {
    const from = m?.key?.remoteJid || m?.chat;
    if (image && !isMediaDown(sock) && typeof sock?.sendMessage === 'function') {
        try {
            return await sock.sendMessage(from, { image: { url: image }, caption }, { quoted: m });
        } catch {
        }
    }
    return await reply(caption);
}

async function sendChoiceList(sock, m, reply, {
    title, body, footer, claimCommand, items, claimed = new Map(), senderNumber = '', extraRows = []
}) {
    const from = m?.key?.remoteJid || m?.chat;
    const listRows = rows(items, { claimCommand, claimed, senderNumber, extraRows });
    if (items?.length && typeof sock?.sendUniversalButton === 'function') {
        try {
            return await sock.sendUniversalButton(from, { title, body, footer }, [
                button.list('Pilih karakter', [{ title: 'Pilihan', rows: listRows }])
            ], m);
        } catch {
        }
    }
    return await reply(body);
}

async function sendCatalogChoice(sock, m, reply, {
    title, body, carouselBody, footer, claimCommand, items, claimed = new Map(), senderNumber = '',
    extraRows = [], prevId = null, nextId = null, page = 1, totalPages = 1
}) {
    const from = m?.key?.remoteJid || m?.chat;
    if (items?.length && typeof sock?.sendCarousel === 'function' && !isMediaDown(sock)) {
        try {
            const cards = items.map((character, index) => {
                const buttons = [button.quick('💍 Lamar', `${claimCommand} #${character.id}`)];
                if (index === 0 && prevId) buttons.push(button.quick('⬅️ Sebelumnya', prevId));
                else if (index === items.length - 1 && nextId) buttons.push(button.quick('➡️ Berikutnya', nextId));
                return {
                    title: clip(character.name, 40),
                    body: `${genderTag(character)} ${genderLabel(character)} • #${character.id}\n🎌 ${clip(character.animeTitle || '-', 48)}\n🏷️ ${clip(character.role || '-', 16)}\n⭐ ${fmt(character.favorites)} favorit${ownerLabel(character, claimed, senderNumber)}`,
                    footer: `Halaman ${page}/${totalPages}`,
                    image: character.image ? { url: character.image } : undefined,
                    buttons
                };
            });
            return await sock.sendCarousel(from, {
                title,
                body: carouselBody || body,
                footer
            }, cards, m);
        } catch {
        }
    }
    return await sendChoiceList(sock, m, reply, {
        title, body, footer, claimCommand, items, claimed, senderNumber, extraRows
    });
}

module.exports = { clip, lines, rows, sendCard, sendChoiceList, sendCatalogChoice, ownerLabel, genderTag, genderLabel };
