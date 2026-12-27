/**
 * Pendaftaran user ke database — .daftar nama.umur.gender • .setgender L/P • .unreg <SN> • .cekdaftar
 * Data: user.registered, regName, age, gender, sn, regTime (lihat lib/data/database.js).
 * Semua teks ada di handler/texts.js.
 * Mewajibkan daftar untuk fitur lain: tambahkan `register: true` di plugin itu, atau aktifkan
 * config.register.enforce (semua command kecuali kategori di config.register.exemptCategories).
 */
const crypto = require('crypto');
const { button } = require('../../lib/wa/rich');

const NAME_RE = /^[\p{L}\p{N} _'-]{2,25}$/u;
const GENDER_ALIASES = {
    l: 'male', lk: 'male', m: 'male', male: 'male',
    lakilaki: 'male', laki: 'male', pria: 'male', cowok: 'male',
    p: 'female', pr: 'female', f: 'female', female: 'female',
    perempuan: 'female', wanita: 'female', cewek: 'female'
};

function newSn(db) {
    const used = new Set(Object.values(db.data.users).map((u) => u.sn).filter(Boolean));
    for (let i = 0; i < 20; i++) {
        const sn = crypto.randomBytes(4).toString('hex').toUpperCase();
        if (!used.has(sn)) return sn;
    }
    return crypto.randomBytes(6).toString('hex').toUpperCase();
}

function parseGender(raw) {
    const key = String(raw || '').toLowerCase().replace(/[^a-z]/g, '');
    return GENDER_ALIASES[key] || '';
}

/** "Budi.17.L" | "Budi|17|P" | "Budi 17 laki-laki" → { name, age, gender } */
function parseRegister(text) {
    const t = String(text || '').trim();
    const m = t.match(/^(.+?)[\s.|,]+(\d{1,3})[\s.|,]+([\p{L}\s-]+)$/u);
    if (!m) return null;
    const genderRaw = m[3].trim();
    return {
        name: m[1].replace(/\s+/g, ' ').trim(),
        age: Number(m[2]),
        gender: parseGender(genderRaw),
        genderRaw
    };
}

module.exports = {
    name: 'Daftar',
    command: ['daftar', 'register', 'reg', 'setgender', 'gantigender', 'unreg', 'unregister', 'cekdaftar', 'mydata'],
    category: 'main',
    description: 'Daftar ke database bot (nama.umur.gender), atur gender, hapus pendaftaran, cek status',
    usage: '.daftar nama.umur.L/P',
    limit: 0,
    register: false,
    async execute(sock, m, { from, command, args, text, prefix, user, db, config, texts, reply }) {
        if (!user) return await reply('❌ Data user tidak tersedia.');
        const min = config.register.minAge, max = config.register.maxAge;

        /* ───── .setgender ───── */
        if (command === 'setgender' || command === 'gantigender') {
            if (!user.registered) return await reply(texts.unregNotRegistered(prefix));
            const raw = String(args[0] || text || '').trim();
            if (!raw) return await reply(texts.setGenderUsage(prefix));
            const gender = parseGender(raw);
            if (!gender) return await reply(texts.setGenderBad);
            user.gender = gender;
            db.markDirty();
            return await reply(texts.setGenderSuccess(user, prefix));
        }

        /* ───── .cekdaftar ───── */
        if (command === 'cekdaftar' || command === 'mydata') {
            const extra = user.registered ? [] : [button.copy('📋 Salin contoh', `${prefix}daftar Budi.17.L`)];
            if (!extra.length) return await reply(texts.cekDaftar(user));
            return await sock.sendUniversalButton(from, { title: '🪪 STATUS PENDAFTARAN', body: `${texts.cekDaftar(user)}\n\n${texts.registerUsage(prefix, min, max)}`, footer: config.footerText }, extra, m);
        }

        /* ───── .unreg ───── */
        if (command === 'unreg' || command === 'unregister') {
            if (!user.registered) return await reply(texts.unregNotRegistered(prefix));
            if (!args[0]) return await reply(texts.unregUsage(prefix));
            if (args[0].toUpperCase() !== user.sn) return await reply(texts.unregWrongSn);
            Object.assign(user, { registered: false, regTime: 0, regName: '', age: -1, gender: '', sn: '' });
            db.markDirty();
            return await reply(texts.unregSuccess);
        }

        /* ───── .daftar ───── */
        if (!config.register.enabled) return await reply(texts.registerDisabled);
        if (user.registered) return await reply(texts.registerAlready(user, prefix));
        if (!text) {
            return await sock.sendUniversalButton(from, { title: '📝 PENDAFTARAN', body: texts.registerUsage(prefix, min, max), footer: config.footerText },
                [button.copy('📋 Salin contoh', `${prefix}daftar Budi.17.L`)], m);
        }
        const parsed = parseRegister(text);
        if (!parsed) return await reply(texts.registerBadFormat(prefix));
        if (!NAME_RE.test(parsed.name)) return await reply(texts.registerBadName);
        if (!Number.isInteger(parsed.age) || parsed.age < min || parsed.age > max) return await reply(texts.registerBadAge(min, max));
        if (!parsed.gender) return await reply(texts.registerBadGender(prefix));

        Object.assign(user, { registered: true, regTime: Date.now(), regName: parsed.name, age: parsed.age, gender: parsed.gender, sn: newSn(db) });
        db.markDirty();
        await reply(texts.registerSuccess(user, prefix));
    },
    _parseRegister: parseRegister,
    _parseGender: parseGender
};
