// Top-bar indicator (PanelMenu.Button). Builds one panel item per `panel-items`
// entry (data-model.md PanelItem.id / PanelItem.format), caps its width at 40% of the
// primary monitor (research.md R12) and hosts the details menu.
import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import {isFormatAllowed} from '../core/panelItems.js';
import {CPU_CORES_USAGE, netPairBase} from '../core/ids.js';
import {TextItem} from './panel/textItem.js';
import {BarItem} from './panel/barItem.js';
import {GraphItem} from './panel/graphItem.js';
import {CoresItem} from './panel/coresItem.js';
import {StackItem} from './panel/stackItem.js';
import {DetailsMenu} from './menu/detailsMenu.js';
import {categoryIcon} from './icons.js';

const WIDTH_CAP = 0.4;
const ITEM_CLASSES = {text: TextItem, bar: BarItem, graph: GraphItem};

export const Indicator = GObject.registerClass(
class RmIndicator extends PanelMenu.Button {
    _init(ctx) {
        super._init(0.5, 'Resource Monitor', false);
        this._ctx = ctx;
        this._items = [];

        this._box = new St.BoxLayout({style_class: 'rm-panel-box', y_align: Clutter.ActorAlign.CENTER});
        this._overflow = new St.Label({text: '…', style_class: 'rm-overflow', visible: false,
            y_align: Clutter.ActorAlign.CENTER});
        this._placeholder = new St.Icon({style_class: 'system-status-icon',
            gicon: categoryIcon(ctx.extensionPath, 'processes'), visible: false});
        this._box.add_child(this._placeholder);
        this._box.add_child(this._overflow);
        this.add_child(this._box);

        // Fixed width: opening a category must not resize the whole menu (long names ellipsize).
        this.menu.box.add_style_class_name('rm-menu');
        this._details = new DetailsMenu({
            menu: this.menu,
            registry: ctx.registry,
            getPrefs: ctx.getPrefs,
            extensionPath: ctx.extensionPath,
            openPreferences: ctx.openPreferences,
        });
        // Built up front: an empty PopupMenu refuses to open, so building it lazily on
        // open-state-changed would never happen. Sources rarely change (sourcesChanged()).
        this._details.rebuild();
        this._openId = this.menu.connect('open-state-changed', (_m, open) => {
            if (open)
                this._details.refresh();
            ctx.onMenuOpen(open);
        });

        Main.panel.addToStatusArea(ctx.uuid, this, Math.max(0, ctx.index), ctx.position);
    }

    rebuild() {
        for (const it of this._items)
            it.destroy();
        this._items = [];
        const {registry, extensionPath} = this._ctx;
        // Text scales through the box font size (items use em), icons explicitly.
        const scale = this._ctx.getPrefs().scale ?? 1;
        this._box.set_style(scale === 1 ? null : `font-size: ${scale.toFixed(2)}em;`);
        for (const item of this._ctx.getItems()) {
            const desc = registry.describe(registry.resolve(item.id)[0] ?? item.id);
            let Cls;
            if (item.id === CPU_CORES_USAGE)
                Cls = CoresItem;
            else if (netPairBase(item.id))
                Cls = StackItem;
            else if (desc && !isFormatAllowed(desc, item))
                Cls = TextItem; // e.g. bar without a scale: degrade to text
            else
                Cls = ITEM_CLASSES[item.format] ?? TextItem;
            const panelItem = new Cls({item, registry, extensionPath, scale});
            this._items.push(panelItem);
            this._box.insert_child_below(panelItem.actor, this._overflow);
        }
        this.refresh();
    }

    sourcesChanged() {
        this.rebuild();
        this._details.rebuild();
    }

    refresh() {
        const prefs = this._ctx.getPrefs();
        for (const it of this._items)
            it.update(prefs);
        this._fit();
        if (this.menu.isOpen)
            this._details.refresh();
    }

    /** Hide trailing items beyond the width cap and show "…" (spec edge case). */
    _fit() {
        const monitor = Main.layoutManager.primaryMonitor;
        const cap = monitor ? monitor.width * WIDTH_CAP : Infinity;
        let used = 0, overflow = false, anyVisible = false;
        for (const it of this._items) {
            if (!it.wantsVisible || overflow) {
                it.actor.visible = false;
                continue;
            }
            const [, natural] = it.actor.get_preferred_width(-1);
            if (used + natural > cap) {
                it.actor.visible = false;
                overflow = true;
                continue;
            }
            it.actor.visible = true;
            anyVisible = true;
            used += natural;
        }
        this._overflow.visible = overflow;
        this._placeholder.visible = !anyVisible && !overflow;
    }

    get overflowing() {
        return this._overflow.visible;
    }

    destroy() {
        if (this._openId) {
            this.menu.disconnect(this._openId);
            this._openId = 0;
        }
        this._details?.destroy();
        this._details = null;
        for (const it of this._items)
            it.destroy();
        this._items = [];
        this._ctx = null;
        super.destroy();
    }
});
