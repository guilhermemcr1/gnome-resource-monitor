// Top 5 processes by CPU and by RAM (FR-013): read-only, menu only.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {_} from '../../core/i18n.js';
import {formatBytes, DASH, formatNumber} from '../../core/format.js';
import {categoryIcon} from '../icons.js';

const N = 5;
export const PROCESSES_READING = 'processes/top';

function makeRow() {
    const item = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
    const box = new St.BoxLayout({style_class: 'rm-menu-row', x_expand: true});
    const name = new St.Label({x_expand: true, y_align: Clutter.ActorAlign.CENTER});
    const value = new St.Label({style_class: 'rm-menu-value', y_align: Clutter.ActorAlign.CENTER});
    box.add_child(name);
    box.add_child(value);
    item.add_child(box);
    return {item, name, value};
}

export class ProcessSection {
    constructor({registry, extensionPath}) {
        this._registry = registry;
        this.item = new PopupMenu.PopupSubMenuMenuItem(_('Processes'), true);
        this.item.icon.gicon = categoryIcon(extensionPath, 'processes');
        this._lists = {};
        for (const [key, title] of [['cpu', _('Top CPU')], ['ram', _('Top memory')]]) {
            const header = makeRow();
            header.name.text = title;
            header.name.add_style_class_name('rm-menu-source');
            this.item.menu.addMenuItem(header.item);
            this._lists[key] = Array.from({length: N}, () => {
                const r = makeRow();
                this.item.menu.addMenuItem(r.item);
                return r;
            });
        }
    }

    refresh(prefs) {
        const top = this._registry.getReading(PROCESSES_READING)?.value ?? {cpu: [], ram: []};
        const fill = (rows, list, fmt) => rows.forEach((r, i) => {
            const p = list[i];
            r.item.visible = !!p;
            if (!p)
                return;
            r.name.text = p.name;
            r.value.text = fmt(p);
        });
        fill(this._lists.cpu, top.cpu ?? [], p => (p.cpuPercent === null ? DASH : `${formatNumber(p.cpuPercent, prefs.decimals ?? 1)}%`));
        fill(this._lists.ram, top.ram ?? [], p => formatBytes(p.rssBytes, prefs.decimals ?? 1));
    }

    destroy() {
        this.item.destroy();
    }
}
