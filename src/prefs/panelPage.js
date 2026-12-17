// "Top bar" page: the ordered `panel-items` list (FR-001, FR-004, FR-014, FR-015).
// Reorder, remove, per-item format/icon/label/scale, "CPU usage per core" switch,
// an "Add" dialog listing pinnable readings, and an estimate of the 40% width cap.
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import Gdk from 'gi://Gdk';
import Adw from 'gi://Adw';
import {_} from '../core/i18n.js';
import {CATEGORY_ORDER} from '../core/registry.js';
import {categoryLabel} from '../core/categories.js';
import {CPU_CORES_USAGE, CPU_TEMP, netPairBase} from '../core/ids.js';
import {worstCaseText} from '../core/format.js';
import {levelGroup} from '../core/levels.js';
import {defaultPanelName, panelName} from '../core/names.js';
import * as items from '../core/panelItems.js';
import {bindEnumCombo, clearGroup, comboRow, describeId, iconButton, nameFor, plainRow, readFormatPrefs} from './common.js';

const FORMAT_LABELS = {text: () => _('Text'), bar: () => _('Level bar'), graph: () => _('Graph')};
// `max` is stored in the reading's canonical unit; edit it in a friendlier one.
const MAX_UNITS = {'B/s': [1048576, 'MiB/s'], 'B': [1073741824, 'GiB'], 'Hz': [1e6, 'MHz']};
const WIDTH_CAP = 0.4; // same cap as the indicator (FR-001 edge case)

/** Rough on-screen width of one item, in logical pixels (estimate only). */
function estimateWidth(registry, item, prefs) {
    const d = describeId(registry, item.id);
    const icon = item.showIcon ? 20 : 0;
    const label = item.showLabel ? panelName(registry, item).length * 7 + 4 : 0;
    let body;
    if (netPairBase(item.id)) {
        body = d ? Math.ceil(worstCaseText(d, prefs).length * 8 * 0.72) : 40;
    } else if (item.id === CPU_CORES_USAGE) {
        const n = registry.resolve(CPU_CORES_USAGE).length || 4;
        body = item.format === 'bar' ? n * 4 : Math.min(n, 8) * 34;
    } else if (item.format === 'bar') {
        body = 8;
    } else if (item.format === 'graph') {
        body = 42;
    } else {
        body = d ? worstCaseText(d, prefs).length * 8 : 48;
    }
    return icon + label + body + 12;
}

function monitorWidth() {
    const monitors = Gdk.Display.get_default()?.get_monitors();
    const m = monitors?.get_n_items() ? monitors.get_item(0) : null;
    return m ? m.get_geometry().width : 1920;
}

export function buildPanelPage({settings, registry, window, onSourcesChanged}) {
    const page = new Adw.PreferencesPage({title: _('Top bar'), icon_name: 'view-list-symbolic'});
    let writing = false;

    const write = list => {
        writing = true;
        items.writeItems(settings, list);
        writing = false;
    };

    // ---- warning (estimated overflow) ----
    const warnGroup = new Adw.PreferencesGroup();
    const warn = new Adw.ActionRow({
        title: _('These items may not fit in the top bar'),
        subtitle: _('The indicator uses at most 40% of the screen width; items that do not fit are grouped under “…”.'),
        css_classes: ['warning'],
    });
    warn.add_prefix(new Gtk.Image({icon_name: 'dialog-warning-symbolic'}));
    warnGroup.add(warn);
    page.add(warnGroup);

    // ---- size of the items in the bar ----
    const sizeGroup = new Adw.PreferencesGroup({title: _('Appearance')});
    const size = new Adw.SpinRow({
        title: _('Size in the top bar'),
        subtitle: _('Text and icons of the items; 100% is the normal size'),
        digits: 0,
        adjustment: new Gtk.Adjustment({lower: 60, upper: 120, step_increment: 5, page_increment: 10}),
        value: Math.round(settings.get_double('panel-scale') * 100),
    });
    size.add_suffix(new Gtk.Label({label: '%', css_classes: ['dim-label']}));
    size.connect('notify::value', () => {
        const v = size.value / 100;
        if (Math.abs(settings.get_double('panel-scale') - v) > 0.001)
            settings.set_double('panel-scale', v);
        refreshWarning();
    });
    const sizeId = settings.connect('changed::panel-scale', () => {
        const v = Math.round(settings.get_double('panel-scale') * 100);
        if (size.value !== v)
            size.value = v;
    });
    page.connect('destroy', () => settings.disconnect(sizeId));
    sizeGroup.add(size);
    const compact = new Adw.SwitchRow({
        title: _('Compact'),
        subtitle: _('Less space between items and whole numbers: 12% instead of 12.3%'),
    });
    settings.bind('panel-compact', compact, 'active', Gio.SettingsBindFlags.DEFAULT);
    sizeGroup.add(compact);

    // ---- position ----
    const position = new Adw.PreferencesGroup({title: _('Position in the top bar')});
    const area = comboRow(_('Area'), [_('Left'), _('Center'), _('Right')]);
    bindEnumCombo(settings, 'panel-position', area, ['left', 'center', 'right']);
    const order = new Adw.SpinRow({
        title: _('Order within the area'),
        subtitle: _('0 places the indicator first'),
        adjustment: new Gtk.Adjustment({lower: 0, upper: 20, step_increment: 1}),
    });
    settings.bind('panel-index', order, 'value', Gio.SettingsBindFlags.DEFAULT);
    position.add(area);
    position.add(order);

    // ---- CPU per core ----
    const cpuGroup = new Adw.PreferencesGroup({title: _('Processor')});
    const perCore = new Adw.SwitchRow({
        title: _('CPU usage per core'),
        subtitle: _('Show one value or bar for each core instead of the average'),
    });
    let syncing = false;
    perCore.connect('notify::active', () => {
        if (syncing)
            return;
        const list = items.readItems(settings);
        if (items.hasPerCore(list) !== perCore.active)
            write(items.setPerCore(list, perCore.active));
        rebuild();
    });
    cpuGroup.add(perCore);
    // Average clock: offered whenever the kernel exposes cpufreq.
    const freqAvailable = !!registry.describe(items.CPU_FREQUENCY);
    const freq = new Adw.SwitchRow({
        title: _('CPU frequency'),
        subtitle: freqAvailable
            ? _('Show the average clock of the cores next to the CPU usage')
            : _('Not available: the kernel does not expose cpufreq on this computer'),
        sensitive: freqAvailable,
    });
    freq.connect('notify::active', () => {
        if (syncing)
            return;
        const list = items.readItems(settings);
        if (items.hasFrequency(list) !== freq.active)
            write(items.setFrequency(list, freq.active));
        rebuild();
    });
    cpuGroup.add(freq);

    // ---- current items ----
    const listGroup = new Adw.PreferencesGroup({
        title: _('Items in the top bar'),
        description: _('Shown from left to right in this order.'),
    });
    const addButton = new Gtk.Button({
        child: new Adw.ButtonContent({icon_name: 'list-add-symbolic', label: _('Add')}),
        css_classes: ['flat'],
        valign: Gtk.Align.CENTER,
    });
    addButton.connect('clicked', () => openAddDialog({settings, registry, window, write, rebuild}));
    listGroup.set_header_suffix(addButton);
    // the items come first: they are what this page is opened for
    for (const group of [listGroup, cpuGroup, sizeGroup, position])
        page.add(group);
    const rows = [];

    function subtitleFor(item) {
        const d = describeId(registry, item.id);
        const parts = [FORMAT_LABELS[item.format]()];
        if (item.showLabel)
            parts.push(`“${panelName(registry, item)}”`);
        if (!d)
            parts.push(_('not available on this computer'));
        return parts.join(' · ');
    }

    function itemRow(list, index) {
        const item = list[index];
        const row = plainRow({
            title: nameFor(registry, item.id),
            subtitle: subtitleFor(item),
            activatable: true,
        });

        // ↑ ↓ reorder (grouped), ✎ opens the item's options, 🗑 removes it.
        // A single suffix box keeps this order.
        const up = iconButton('go-up-symbolic', _('Move left in the top bar'), () => {
            write(items.move(items.readItems(settings), index, index - 1));
            rebuild();
        });
        up.sensitive = index > 0;
        const down = iconButton('go-down-symbolic', _('Move right in the top bar'), () => {
            write(items.move(items.readItems(settings), index, index + 1));
            rebuild();
        });
        down.sensitive = index < list.length - 1;
        const edit = iconButton('document-edit-symbolic', _('Edit'), () => openItemDialog(item.id));
        const remove = iconButton('user-trash-symbolic', _('Remove from the top bar'), () => {
            write(items.removeAt(items.readItems(settings), index));
            rebuild();
        });
        const arrows = new Gtk.Box({css_classes: ['linked'], valign: Gtk.Align.CENTER});
        arrows.append(up);
        arrows.append(down);
        const actions = new Gtk.Box({spacing: 6, valign: Gtk.Align.CENTER});
        actions.append(arrows);
        actions.append(new Gtk.Separator({orientation: Gtk.Orientation.VERTICAL, margin_top: 6, margin_bottom: 6,
            margin_start: 6, margin_end: 6}));
        actions.append(edit);
        actions.append(remove);
        row.add_suffix(actions);
        row.set_activatable_widget(edit); // clicking the row also opens the options
        return row;
    }

    /** Options of one item (format, icon, name, scale) in a dialog. */
    function openItemDialog(id) {
        const current = () => items.readItems(settings).find(i => i.id === id);
        const item = current();
        if (!item)
            return;
        const d = describeId(registry, id);
        const update = patch => {
            const cur = items.readItems(settings);
            const k = cur.findIndex(i => i.id === id);
            if (k < 0)
                return;
            cur[k] = {...cur[k], ...patch};
            write(cur);
            refreshWarning();
        };
        const formatsFor = it => {
            const f = items.allowedFormats(d, it);
            if (!f.includes(it.format))
                f.push(it.format); // keep the stored value visible even if unknown here
            return f;
        };

        const dialog = new Adw.Dialog({title: nameFor(registry, id), content_width: 460});
        const view = new Adw.ToolbarView();
        view.add_top_bar(new Adw.HeaderBar());
        const page = new Adw.PreferencesPage();
        const group = new Adw.PreferencesGroup();
        page.add(group);

        let formats = formatsFor(item);
        const format = new Adw.ComboRow({
            title: _('Format'),
            model: Gtk.StringList.new(formats.map(f => FORMAT_LABELS[f]())),
            selected: formats.indexOf(item.format),
        });
        format.connect('notify::selected', () => {
            const f = formats[format.selected];
            if (f && f !== current()?.format)
                update({format: f});
        });
        group.add(format);

        const icon = new Adw.SwitchRow({title: _('Show icon'), active: item.showIcon});
        icon.connect('notify::active', () => update({showIcon: icon.active}));
        group.add(icon);
        if (levelGroup(d)) {
            const level = new Adw.SwitchRow({
                title: _('Color by level'),
                subtitle: _('Normal, medium or high, as set in “Colors and alerts”'),
                active: item.levelColor,
            });
            level.connect('notify::active', () => update({levelColor: level.active}));
            group.add(level);
        }

        const nameGroup = new Adw.PreferencesGroup({title: _('Name')});
        const label = new Adw.SwitchRow({title: _('Show name'), active: item.showLabel});
        nameGroup.add(label);
        // Editable name: empty = the default short name.
        const nameEntry = new Adw.EntryRow({
            title: _('Name in the top bar (default: %s)').replace('%s', defaultPanelName(registry, id)),
            text: item.label ?? '',
            show_apply_button: true,
            use_markup: false,
            sensitive: item.showLabel,
        });
        nameEntry.connect('apply', () => update({label: nameEntry.text.trim()}));
        nameGroup.add(nameEntry);
        label.connect('notify::active', () => {
            nameEntry.sensitive = label.active;
            update({showLabel: label.active});
        });
        page.add(nameGroup);

        if (d && !['text', 'state'].includes(d.kind) && id !== CPU_CORES_USAGE) {
            const [factor, unit] = MAX_UNITS[d.unit] ?? [1, d.unit ?? ''];
            const scaleGroup = new Adw.PreferencesGroup({title: _('Scale')});
            const max = new Adw.SpinRow({
                title: _('Scale maximum'),
                subtitle: d.scaleMax > 0
                    ? _('Used by the bar and the graph; 0 uses the sensor’s own limit')
                    : _('Used by the bar and the graph; 0 scales the graph automatically'),
                digits: factor === 1 && unit !== 'V' ? 0 : 1,
                adjustment: new Gtk.Adjustment({lower: 0, upper: 1e6, step_increment: 1, page_increment: 10}),
                value: item.max / factor,
            });
            max.add_suffix(new Gtk.Label({label: unit, css_classes: ['dim-label']}));
            max.connect('notify::value', () => {
                update({max: max.value * factor});
                // the bar format needs a scale: refresh the format choices
                const it = current();
                const next = it ? formatsFor(it) : formats;
                if (next.join() !== formats.join()) {
                    formats = next;
                    format.model = Gtk.StringList.new(formats.map(f => FORMAT_LABELS[f]()));
                    format.selected = Math.max(0, formats.indexOf(it.format));
                }
            });
            scaleGroup.add(max);
            page.add(scaleGroup);
        }

        view.set_content(page);
        dialog.set_child(view);
        dialog.connect('closed', () => rebuild()); // refresh the row subtitles
        dialog.present(window);
    }

    function refreshWarning() {
        const list = items.readItems(settings);
        const prefs = readFormatPrefs(settings);
        const total = list.reduce((sum, i) => sum + estimateWidth(registry, i, prefs), 0) *
            settings.get_double('panel-scale');
        warnGroup.visible = total > monitorWidth() * WIDTH_CAP;
    }

    function rebuild() {
        const list = items.readItems(settings);
        clearGroup(listGroup, rows);
        if (!list.length) {
            const empty = new Adw.ActionRow({
                title: _('Nothing in the top bar'),
                subtitle: _('Only the indicator icon is shown. Use “Add” to pin a reading.'),
            });
            listGroup.add(empty);
            rows.push(empty);
        }
        list.forEach((_i, k) => {
            const r = itemRow(list, k);
            listGroup.add(r);
            rows.push(r);
        });
        syncing = true;
        perCore.active = items.hasPerCore(list);
        freq.active = items.hasFrequency(list);
        syncing = false;
        refreshWarning();
    }

    const ids = ['changed::panel-items', 'changed::temperature-unit', 'changed::network-unit',
        'changed::decimal-places', 'changed::sensor-aliases', 'changed::panel-compact']
        .map(sig => settings.connect(sig, () => !writing && rebuild()));
    page.connect('destroy', () => ids.forEach(id => settings.disconnect(id)));
    onSourcesChanged(page, rebuild);

    rebuild();
    return page;
}

/** Readings that can be pinned, plus the useful aggregated IDs (contracts/metric-ids.md). */
export function pinnableEntries(registry) {
    const entries = [];
    if (registry.resolve(CPU_TEMP).length)
        entries.push({id: CPU_TEMP, category: 'sensors', title: nameFor(registry, CPU_TEMP), subtitle: _('Chosen automatically')});
    for (const metric of ['usage', 'temperature', 'vram_used', 'power']) {
        const id = `gpu/primary/${metric}`;
        if (registry.resolve(id).length && describeId(registry, id))
            entries.push({id, category: 'gpu', title: nameFor(registry, id), subtitle: _('Dedicated GPU when present')});
    }
    for (const s of registry.listSources()) {
        if (s.category === 'network') {
            const id = `${s.id}/rxtx`;
            entries.push({id, category: 'network', title: nameFor(registry, id), subtitle: s.label});
        }
        for (const r of s.readings) {
            if (r.pinnable === false)
                continue;
            entries.push({
                id: r.id, category: s.category,
                title: registry.getDisplayName(r.id), subtitle: s.label,
            });
        }
    }
    return entries;
}

function openAddDialog({settings, registry, window, write, rebuild}) {
    const pinned = new Set(items.readItems(settings).map(i => i.id));
    const dialog = new Adw.Dialog({title: _('Add to the top bar'), content_width: 460, content_height: 560});
    const view = new Adw.ToolbarView();
    view.add_top_bar(new Adw.HeaderBar());
    const search = new Gtk.SearchEntry({placeholder_text: _('Search readings'), margin_start: 12, margin_end: 12, margin_top: 6, margin_bottom: 6});
    view.add_top_bar(search);

    const page = new Adw.PreferencesPage();
    const all = [];
    const groups = [];
    const entries = pinnableEntries(registry);
    for (const category of CATEGORY_ORDER) {
        const inCat = entries.filter(e => e.category === category);
        if (!inCat.length)
            continue;
        const group = new Adw.PreferencesGroup({title: categoryLabel(category)});
        const groupRows = [];
        for (const e of inCat) {
            const row = plainRow({
                title: e.title,
                subtitle: pinned.has(e.id) ? _('Already in the top bar') : e.subtitle,
                activatable: !pinned.has(e.id),
                sensitive: !pinned.has(e.id),
                tooltip_text: e.id,
            });
            row.add_suffix(new Gtk.Image({icon_name: 'list-add-symbolic'}));
            row.connect('activated', () => {
                const list = items.readItems(settings);
                write([...list, {id: e.id, format: 'text', showIcon: true, showLabel: false, max: 0, label: '', levelColor: true}]);
                rebuild();
                dialog.close();
            });
            row._haystack = `${e.title} ${e.subtitle} ${e.id}`.toLowerCase();
            group.add(row);
            groupRows.push(row);
            all.push(row);
        }
        groups.push([group, groupRows]);
        page.add(group);
    }
    search.connect('search-changed', () => {
        const q = search.text.trim().toLowerCase();
        for (const r of all)
            r.visible = !q || r._haystack.includes(q);
        for (const [g, rs] of groups)
            g.visible = rs.some(r => r.visible);
    });
    view.set_content(page);
    dialog.set_child(view);
    dialog.present(window);
    search.grab_focus();
}
