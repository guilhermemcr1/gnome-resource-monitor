// Helpers shared by the preference pages (no Shell imports — constitution I).
import Gdk from 'gi://Gdk';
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
        compact: settings.get_boolean('panel-compact'),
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

/**
 * Row for free text (names given by the user or by the hardware), never read as markup.
 * Adw.ActionRow applies `subtitle` before `use_markup` when both are given to the constructor.
 */
export function plainRow({subtitle, ...properties}) {
    const row = new Adw.ActionRow({...properties, use_markup: false});
    row.subtitle = subtitle ?? '';
    return row;
}

/** Button that picks an opaque color, as '#rrggbb'. */
export function colorButton(color, onPicked) {
    const rgba = new Gdk.RGBA();
    rgba.parse(color);
    const button = new Gtk.ColorDialogButton({
        dialog: new Gtk.ColorDialog({with_alpha: false}), rgba, valign: Gtk.Align.CENTER,
    });
    button.connect('notify::rgba', () => {
        const {red, green, blue} = button.rgba;
        onPicked(`#${[red, green, blue].map(c => Math.round(c * 255).toString(16).padStart(2, '0')).join('')}`);
    });
    return button;
}

function findWidget(root, Type) {
    if (root instanceof Type)
        return root;
    for (let child = root.get_first_child(); child; child = child.get_next_sibling()) {
        const hit = findWidget(child, Type);
        if (hit)
            return hit;
    }
    return null;
}

/** Keep a property at a value, whatever the window's own adaptive layout sets. */
function hold(object, name, value) {
    const apply = () => {
        if (object[name] !== value)
            object[name] = value;
    };
    apply();
    object.connect(`notify::${name.replaceAll('_', '-')}`, apply);
}

/**
 * Show the page tabs at the bottom at any window width. Adw.PreferencesWindow already has
 * them, but only for narrow windows; without these widgets its normal layout stays.
 */
export function tabsAtBottom(window) {
    const bar = findWidget(window, Adw.ViewSwitcherBar);
    const header = findWidget(window, Adw.HeaderBar)?.title_widget;
    const tabs = header ? findWidget(header, Adw.ViewSwitcher) : null;
    const title = header ? findWidget(header, Adw.WindowTitle) : null;
    const stack = tabs?.get_parent();
    if (!bar || !title || !(stack instanceof Gtk.Stack) || title.get_parent() !== stack)
        return;
    hold(bar, 'reveal', true);
    hold(stack, 'visible_child', title);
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
