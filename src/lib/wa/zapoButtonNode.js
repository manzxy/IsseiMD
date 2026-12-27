/**
 * Routing node tombol native-flow.
 *
 * zapo-js sudah membangun `<biz><interactive type="native_flow" v="1">
 * <native_flow .../></interactive></biz>` sendiri lewat
 * `resolveOutboundMessageAttrs` + `buildButtonAddonNode`:
 *   - tombol biasa / mixed  → `<native_flow v="9" name="mixed"/>`
 *   - payment_info         → `<native_flow name="payment_info"/>`
 *   - review_and_pay       → `<native_flow name="order_details"/>`
 *   - form_message         → `<native_flow name="form_message"/>`
 *   - listMessage          → `<biz><list v="2" type="product_list"/></biz>`
 * Jangan menambah atribut/quality_control: WA-JS (nativeFlowBiz) menunjukkan
 * tambahan itu membuat sebagian klien tidak merender tombol.
 *
 * Satu-satunya celah zapo: CAROUSEL. `interactiveMessage.carouselMessage`
 * tidak punya `nativeFlowMessage` di level atas, sehingga resolver zapo
 * menganggapnya bukan pesan tombol dan tidak menyisipkan `<biz>`. WhatsApp
 * tetap butuh `<biz>` mixed agar kartu geser dirender → kita tambal resolver-nya.
 *
 * Modul ini idempoten dan aman kalau struktur internal zapo berubah.
 */
const path = require('path');
const { logWarn } = require('../core/logger');

let patched = false;

function isCarouselMessage(message, unwrap) {
    try {
        const msg = typeof unwrap === 'function' ? unwrap(message) : message;
        return Boolean(msg?.interactiveMessage?.carouselMessage);
    } catch {
        return false;
    }
}

/** zapo tidak menandai carousel sebagai pesan tombol; tambal resolver-nya. */
function patchCarouselAddon() {
    const dist = path.dirname(require.resolve('zapo-js'));
    const content = require(path.join(dist, 'message', 'encode', 'content.js'));
    if (content.__manzxyCarouselPatched) return true;

    const originalAttrs = content.resolveOutboundMessageAttrs;
    if (typeof originalAttrs !== 'function') return false;
    content.resolveOutboundMessageAttrs = function resolveOutboundMessageAttrs(message) {
        const attrs = originalAttrs.call(this, message);
        if (attrs?.buttonAddonKind) return attrs;
        if (isCarouselMessage(message, content.unwrapMessage)) return { ...attrs, buttonAddonKind: 'interactive' };
        return attrs;
    };

    const originalKind = content.resolveButtonAddonKind;
    if (typeof originalKind === 'function') {
        content.resolveButtonAddonKind = function resolveButtonAddonKind(message) {
            return originalKind.call(this, message) || (isCarouselMessage(message, content.unwrapMessage) ? 'interactive' : null);
        };
    }
    content.__manzxyCarouselPatched = true;
    return true;
}

function patchButtonRouting() {
    if (patched) return true;
    try {
        patched = patchCarouselAddon();
        return patched;
    } catch (err) {
        logWarn('ZAPO', `Gagal menambal routing tombol: ${err.message}`);
        return false;
    }
}

const isPatched = () => patched;
module.exports = { patchButtonRouting, isCarouselMessage, isPatched };
