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
import {openSystemMonitor} from './systemMonitor.js';
import {categoryIcon} from './icons.js';

const WIDTH_CAP = 0.4;
const ITEM_CLASSES = {text: TextItem, bar: BarItem, graph: GraphItem};

export const Indicator = GObject.registerClass(
class RmIndicator extends PanelMenu.Button {
    _init(ctx) {
        super._init(0.5, 'Resource Monitor', false);
        this._ctx = ctx;
        this._items = [];
        this._fitKey = null;

        this._box = new St.BoxLayout({style_class: 'rm-panel-box', y_align: Clutter.ActorAlign.CENTER});
        this._overflow = new St.Label({text: '…', style_class: 'rm-overflow', visible: false,
            y_align: Clutter.ActorAlign.CENTER});
        this._placeholder = new St.Icon({style_class: 'system-status-icon',
            gicon: categoryIcon(ctx.extensionPath, 'processes'), visible: false});
        this._box.add_child(this._placeholder);
        this._box.add_child(this._overflow);
        this.add_child(this._box);
        // a different font or theme changes every width
        this._box.connect('style-changed', () => {
            this._fitKey = null;
        });
        this._addClickActions();

        this._details = new DetailsMenu({
            menu: this.menu,
            registry: ctx.registry,
            history: ctx.history,
            getPrefs: ctx.getPrefs,
            extensionPath: ctx.extensionPath,
            openPreferences: ctx.openPreferences,
        });
        this._openId = this.menu.connect('open-state-changed', (_m, open) => {
            ctx.onMenuOpen(open);
            if (open)
                this._details.opened();
        });

        this.connect('notify::hover', () => {
            if (this.hover && !this.menu.isOpen)
                this._details.prepare();
        });

        Main.panel.addToStatusArea(ctx.uuid, this, Math.max(0, ctx.index), ctx.position);
    }

    /** Left button: menu (PanelMenu.Button). Middle: system monitor. Right: preferences. */
    _addClickActions() {
        const actions = new Map([
            [Clutter.BUTTON_MIDDLE, () => openSystemMonitor()],
            [Clutter.BUTTON_SECONDARY, () => this._ctx.openPreferences()],
        ]);
        const run = button => {
            this.menu.close();
            actions.get(button)();
        };
        // GNOME 48 and 49: PanelMenu.Button opens the menu from its event handler, for any
        // button. Stopping the event here, before that handler, keeps the menu closed.
        if (!this._clickGesture) {
            this.connect('event', (_actor, event) => {
                if (event.type() !== Clutter.EventType.BUTTON_PRESS || !actions.has(event.get_button()))
                    return Clutter.EVENT_PROPAGATE;
                run(event.get_button());
                return Clutter.EVENT_STOP;
            });
            return;
        }
        // GNOME 50 and later: click gestures.
        this._clickGesture.set_required_button(Clutter.BUTTON_PRIMARY);
        for (const button of actions.keys()) {
            const gesture = new Clutter.ClickGesture();
            gesture.set_required_button(button);
            gesture.connect('recognize', () => run(button));
            this.add_action(gesture);
        }
    }

    _panelPrefs() {
        const prefs = this._ctx.getPrefs();
        return {...prefs, compact: prefs.compactPanel};
    }

    rebuild() {
        for (const it of this._items)
            it.destroy();
        this._items = [];
        this._fitKey = null;
        const {registry, history, extensionPath} = this._ctx;
        if (this._ctx.getPrefs().compactPanel)
            this._box.add_style_class_name('rm-compact');
        else
            this._box.remove_style_class_name('rm-compact');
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
            const panelItem = new Cls({item, registry, history, extensionPath, scale});
            this._items.push(panelItem);
            this._box.insert_child_below(panelItem.actor, this._overflow);
        }
        this.refresh();
    }

    sourcesChanged() {
        this.rebuild();
        this._details.invalidate();
    }

    refresh() {
        const prefs = this._panelPrefs();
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
        // Measuring is the expensive part of a cycle: skip it while no item changed size.
        const key = `${cap}|${this._items.map(it => `${it.wantsVisible}:${it.layoutVersion}`).join()}`;
        if (key === this._fitKey)
            return;
        this._fitKey = key;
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
