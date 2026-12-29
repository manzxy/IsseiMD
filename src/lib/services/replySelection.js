/**
 * Penyimpanan hasil pencarian per chat dan per ID pesan.
 * Dipakai agar user bisa memilih hasil cukup dengan membalas (reply) pesan daftar hasil.
 */
function createStore({ ttlMs = 10 * 60 * 1000, maxChat = 40, maxMessage = 120 } = {}) {
    const byChat = new Map();
    const byMessage = new Map();

    const alive = (entry) => Boolean(entry) && Date.now() - entry.at <= ttlMs;

    function pruneMessage() {
        while (byMessage.size > maxMessage) {
            const oldest = byMessage.keys().next().value;
            byMessage.delete(oldest);
        }
    }

    function remember(chatId, query, results, messageId = '') {
        const entry = {
            chatId: String(chatId || ''),
            query: String(query || ''),
            results: Array.isArray(results) ? results : [],
            messageId: String(messageId || ''),
            at: Date.now()
        };
        if (byChat.size >= maxChat && !byChat.has(entry.chatId)) {
            const oldest = byChat.keys().next().value;
            byChat.delete(oldest);
        }
        byChat.set(entry.chatId, entry);
        if (entry.messageId) {
            byMessage.set(entry.messageId, entry);
            pruneMessage();
        }
        return entry;
    }

    function getByMessage(messageId) {
        if (!messageId) return null;
        const entry = byMessage.get(String(messageId));
        if (!alive(entry)) {
            byMessage.delete(String(messageId));
            return null;
        }
        return entry;
    }

    function getByChat(chatId) {
        const entry = byChat.get(String(chatId || ''));
        if (!alive(entry)) {
            byChat.delete(String(chatId || ''));
            return null;
        }
        return entry;
    }

    function resolve(chatId, messageId = '') {
        if (messageId) {
            const byMsg = getByMessage(messageId);
            if (byMsg && (!chatId || byMsg.chatId === String(chatId))) return byMsg;
        }
        return getByChat(chatId);
    }

    function clear() {
        byChat.clear();
        byMessage.clear();
    }

    return { remember, getByMessage, getByChat, resolve, clear, ttlMs };
}

module.exports = { createStore };
