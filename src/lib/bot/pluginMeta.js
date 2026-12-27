const prettify = (s) => String(s || '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function commandsOf(plugin) {
    if (!plugin?.command) return [];
    return (Array.isArray(plugin.command) ? plugin.command : [plugin.command]).map((c) => String(c).toLowerCase());
}

function normalize(plugin, { category, fileName } = {}) {
    if (!plugin || typeof plugin !== 'object') return plugin;

    const commands = commandsOf(plugin);
    const primary = commands[0] || '';

    if (!plugin.name) plugin.name = prettify(primary || fileName?.replace(/\.js$/i, '') || 'Plugin');
    if (!plugin.description) plugin.description = commands.length ? `Perintah ${commands.map((c) => `.${c}`).join(', ')}` : 'Plugin bot';
    if (!plugin.usage) plugin.usage = primary ? `.${primary}` : '';
    if (plugin.order === undefined || plugin.order === null || !Number.isFinite(Number(plugin.order))) plugin.order = 50;

    plugin.meta = {
        category: String(plugin.category || category || 'lain').toLowerCase(),
        fileName: fileName || plugin.fileName || '',
        commands,
        primary,
        aliases: commands.slice(1),
        search: [plugin.name, primary, ...commands, plugin.description, plugin.category]
            .filter(Boolean).join(' ').toLowerCase()
    };
    return plugin;
}

module.exports = { normalize, commandsOf, prettify };
