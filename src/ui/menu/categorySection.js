// One collapsible menu section per data-model.md Source.category, one block per Source.
// Shows Source.state: "sleeping" for suspended GPUs, stateReason when unsupported.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {_} from '../../core/i18n.js';
import {formatReading} from '../../core/format.js';
import {categoryIcon} from '../icons.js';
import {CATEGORY_LABELS} from '../../core/categories.js';
import {splitPerCore} from '../../core/cores.js';

function row(name, styleClass = 'rm-menu-row') {
    const item = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
    const box = new St.BoxLayout({style_class: styleClass, x_expand: true});
    const label = new St.Label({text: name, x_expand: true, y_align: Clutter.ActorAlign.CENTER});
    const value = new St.Label({style_class: 'rm-menu-value', y_align: Clutter.ActorAlign.CENTER});
    box.add_child(label);
    box.add_child(value);
    item.add_child(box);
    return {item, label, value};
}

/** Row with a name and N right-aligned value columns (per-core table). */
function tableRow(name, columns, styleClass = 'rm-menu-row rm-core-row') {
    const item = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false, style_class: 'rm-core-item'});
    const box = new St.BoxLayout({style_class: styleClass, x_expand: true});
    box.add_child(new St.Label({text: name, x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
    const values = columns.map(cls => {
        const label = new St.Label({style_class: `rm-menu-value ${cls}`, y_align: Clutter.ActorAlign.CENTER});
        box.add_child(label);
        return label;
    });
    item.add_child(box);
    return {item, values};
}

export class CategorySection {
    constructor({category, sources, registry, hidden, extensionPath}) {
        this._registry = registry;
        this._rows = new Map(); // readingId → {label, value}
        this._sourceNotes = new Map(); // sourceId → St.Label
        this.item = new PopupMenu.PopupSubMenuMenuItem(CATEGORY_LABELS[category]?.() ?? category, true);
        this.item.icon.gicon = categoryIcon(extensionPath, category);

        for (const source of sources) {
            const readings = source.readings.filter(d => !hidden.has(d.id));
            if (!readings.length && source.state === 'active')
                continue;
            const header = row(source.label, 'rm-menu-row rm-menu-source');
            this.item.menu.addMenuItem(header.item);
            this._sourceNotes.set(source.id, header.value);
            // Per-core usage and frequency go into one table at the end (core · usage · clock).
            const {cores, rest} = splitPerCore(readings);
            for (const d of rest) {
                const r = row(registry.getDisplayName(d.id));
                this.item.menu.addMenuItem(r.item);
                this._rows.set(d.id, r);
            }
            if (cores.length)
                this._addCoreTable(cores);
        }
    }

    _addCoreTable(cores) {
        const header = tableRow(_('Core'), ['rm-core-usage', 'rm-core-freq'], 'rm-menu-row rm-core-row rm-core-header');
        header.values[0].text = _('Usage');
        header.values[1].text = _('Frequency');
        this.item.menu.addMenuItem(header.item);
        for (const core of cores) {
            const name = core.usage ? this._registry.getDisplayName(core.usage.id) : _('Core %d').replace('%d', core.index);
            const r = tableRow(name, ['rm-core-usage', 'rm-core-freq']);
            this.item.menu.addMenuItem(r.item);
            // same {value} shape as the other rows, so refresh() needs no special case
            if (core.usage)
                this._rows.set(core.usage.id, {value: r.values[0]});
            if (core.frequency)
                this._rows.set(core.frequency.id, {value: r.values[1]});
        }
    }

    get isEmpty() {
        return this._sourceNotes.size === 0;
    }

    refresh(prefs) {
        for (const [sourceId, note] of this._sourceNotes) {
            const s = this._registry.getSource(sourceId);
            let text = '';
            if (s?.state === 'sleeping')
                text = _('sleeping');
            else if (s?.state === 'unsupported')
                text = s.stateReason ?? _('not supported');
            else if (s?.state === 'gone')
                text = _('unavailable');
            if (note.text !== text)
                note.text = text;
        }
        for (const [id, r] of this._rows) {
            const text = formatReading(this._registry.getReading(id), prefs);
            if (r.value.text !== text)
                r.value.text = text;
        }
    }

    destroy() {
        this._rows.clear();
        this._sourceNotes.clear();
        this.item.destroy();
    }
}
