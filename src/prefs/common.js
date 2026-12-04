// Helpers shared by the preference pages (no Shell imports — constitution I).
import Gtk from 'gi://Gtk';
import Adw from 'gi://Adw';
import {CPU_CORES_USAGE, CPU_TEMP, GPU_PRIMARY_PREFIX, netPairBase} from '../core/ids.js';
import {_} from '../core/i18n.js';
import {defaultPanelName} from '../core/names.js';

/** Display preferences, same shape the indicator uses for formatting. */
export function readFormatPrefs(settings) {
    return {
        temperatureUnit: settings.get_string('temperature-unit'),
        networkUnit: settings.get_string('network-unit'),
        decimals: settings.get_int('decimal-places'),
    };
}

/** Descriptor for any panel ID, aggregated IDs resolved to their first concrete reading. */
export function describeId(registry, id) {
    const [first] = registry.resolve(id);
    return first ? registry.describe(first) : null;
}

/**
 * Descriptive name of a panel ID for the preferences: "<short name> · <what>", e.g.
 * "CPU · Usage", "RAM · Usage", "nvme0n1 · Read", "Package id 0 · CPU (coretemp)".
 */
export function nameFor(registry, id) {
    if (id === CPU_CORES_USAGE)
        return _('CPU usage per core');
    if (id === CPU_TEMP)
        return _('CPU temperature (automatic)');
    const short = defaultPanelName(registry, id);
    if (netPairBase(id))
        return `${short} · ${_('Upload and download (compact)')}`;
    if (id.startsWith(GPU_PRIMARY_PREFIX)) {
        const d = describeId(registry, id);
        return `${_('Primary GPU')} · ${d?.label ?? id.slice(GPU_PRIMARY_PREFIX.length)}`;
    }
    const d = registry.describe(id);
    const what = d?.label ?? null;
    if (what && what !== short)
        return `${short} · ${what}`;
    const source = d ? registry.getSource(d.sourceId)?.label : null;
    return source && source !== short ? `${short} · ${source}` : short;
}

/** Map a string-enum key onto an Adw.ComboRow (both directions). */
export function bindEnumCombo(settings, key, row, values) {
    const sync = () => {
        const i = values.indexOf(settings.get_string(key));
        if (i >= 0 && row.selected !== i)
            row.selected = i;
    };
    sync();
    row.connect('notify::selected', () => {
        const v = values[row.selected];
        if (v && settings.get_string(key) !== v)
            settings.set_string(key, v);
    });
    const id = settings.connect(`changed::${key}`, sync);
    row.connect('destroy', () => settings.disconnect(id));
}

export function comboRow(title, labels, subtitle = null) {
    return new Adw.ComboRow({title, subtitle, model: Gtk.StringList.new(labels)});
}

export function iconButton(iconName, tooltip, onClick) {
    const b = new Gtk.Button({
        icon_name: iconName, tooltip_text: tooltip,
        valign: Gtk.Align.CENTER, css_classes: ['flat'],
    });
    b.connect('clicked', onClick);
    return b;
}

/** Remove every child previously added with add() to an Adw.PreferencesGroup. */
export function clearGroup(group, rows) {
    for (const r of rows)
        group.remove(r);
    rows.length = 0;
}
