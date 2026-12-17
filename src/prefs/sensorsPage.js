// "Sensors" page: every discovered reading grouped by category and source; rename via
// `sensor-aliases`, hide from the menu via `hidden-readings` (FR-018).
import Gtk from 'gi://Gtk';
import GLib from 'gi://GLib';
import Adw from 'gi://Adw';
import {_} from '../core/i18n.js';
import {CATEGORY_ORDER} from '../core/registry.js';
import {categoryLabel} from '../core/categories.js';

function readAliases(settings) {
    return settings.get_value('sensor-aliases').deepUnpack();
}

function writeAlias(settings, id, name) {
    const aliases = readAliases(settings);
    const clean = name.trim();
    if (clean)
        aliases[id] = clean;
    else
        delete aliases[id]; // empty alias = original name (contracts/gsettings-schema.md)
    settings.set_value('sensor-aliases', new GLib.Variant('a{ss}', aliases));
}

function setHidden(settings, id, hidden) {
    const set = new Set(settings.get_strv('hidden-readings'));
    if (hidden)
        set.add(id);
    else
        set.delete(id);
    settings.set_strv('hidden-readings', [...set]);
}

function readingRow(settings, reading, aliases, hidden) {
    const original = reading.label ?? reading.rawLabel ?? reading.id;
    const row = new Adw.EntryRow({
        title: original,
        use_markup: false,
        text: aliases[reading.id] ?? '',
        show_apply_button: true,
        tooltip_text: reading.id,
    });
    row.connect('apply', () => writeAlias(settings, reading.id, row.text));

    const visible = new Gtk.Switch({
        active: !hidden.has(reading.id),
        valign: Gtk.Align.CENTER,
        tooltip_text: _('Show in the details menu'),
    });
    visible.connect('notify::active', () => setHidden(settings, reading.id, !visible.active));
    row.add_suffix(visible);
    return row;
}

export function buildSensorsPage({settings, registry}) {
    const page = new Adw.PreferencesPage({title: _('Sensors'), icon_name: 'rm-temperature-symbolic'});
    const intro = new Adw.PreferencesGroup({
        description: _('Type a new name and press Enter to rename a reading; leave it empty to use the original name. The switch hides a reading from the details menu.'),
    });
    page.add(intro);

    const aliases = readAliases(settings);
    const hidden = new Set(settings.get_strv('hidden-readings'));
    const sources = registry.listSources().filter(s => !['processes', 'ping'].includes(s.category) && s.readings.length);

    for (const category of CATEGORY_ORDER) {
        const inCat = sources.filter(s => s.category === category);
        if (!inCat.length)
            continue;
        const group = new Adw.PreferencesGroup({title: categoryLabel(category)});
        for (const source of inCat) {
            const expander = new Adw.ExpanderRow({
                title: source.label,
                use_markup: false,
                subtitle: source.state === 'sleeping' ? _('sleeping') : '',
            });
            for (const reading of source.readings)
                expander.add_row(readingRow(settings, reading, aliases, hidden));
            group.add(expander);
        }
        page.add(group);
    }

    if (!sources.length) {
        page.add(new Adw.PreferencesGroup({
            description: _('No sensors were found on this computer.'),
        }));
    }
    return page;
}
