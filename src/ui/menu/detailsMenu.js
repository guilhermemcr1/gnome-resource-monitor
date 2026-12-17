// Details menu: header with shortcuts and a scrollable board of cards (US3, FR-005): the
// processor across the top and the other cards in two columns, or one on a narrow monitor.
import GLib from 'gi://GLib';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {_} from '../../core/i18n.js';
import {balanceColumns} from '../../core/columns.js';
import {formatNumber} from '../../core/format.js';
import {DEFAULT_CAPACITY} from '../../core/history.js';
import {buildSummary} from '../../core/summary.js';
import {categoryIcon} from '../icons.js';
import {findSystemMonitor, openSystemMonitor} from '../systemMonitor.js';
import {column, row, label, setText} from './widgets.js';
import {buildCards} from './cards.js';
import {processCard} from './processCard.js';

const COPIED_MS = 1500;
const FRAME_BUDGET_US = 2000; // of each frame, for new values; the rest belongs to the animations
const WIDE_MENU_PX = 1000; // a monitor narrower than this gets a single column

export class DetailsMenu {
    constructor({menu, registry, history, getPrefs, extensionPath, openPreferences}) {
        this._menu = menu;
        this._registry = registry;
        this._history = history;
        this._getPrefs = getPrefs;
        this._extensionPath = extensionPath;
        this._openPreferences = openPreferences;
        this._cards = [];
        this._expanded = new Set(); // keys of the open cards, kept across rebuilds
        this._stale = true;
        this._wide = true;
        this._copiedId = 0;
        this._pending = []; // cards still to refresh, at least one per frame
        this._laterId = 0;

        this._actor = column('rm-menu', {x_expand: true});
        this._actor.add_child(this._buildHeader());
        this._list = column('rm-cards', {x_expand: true});
        this._scrollView = new St.ScrollView({
            style_class: 'rm-scroll', child: this._list, x_expand: true, y_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER, overlay_scrollbars: true,
        });
        this._actor.add_child(this._scrollView);
        menu.box.add_child(this._actor);
        // Blur my Shell would blur again, on every change behind it, an area this large; and text
        // behind the cards makes them harder to read. The stylesheet gives the menu a background.
        menu.box.add_style_class_name('rm-popup');
        menu.actor.add_style_class_name('bms-popup-blur-skip');
    }

    _buildHeader() {
        const header = row('rm-menu-header', {x_expand: true});
        header.add_child(label('rm-menu-title', {text: _('Resource Monitor')}));
        this._period = label('rm-dim', {x_expand: true}); // what every graph covers
        header.add_child(this._period);
        const add = (name, icon, run) => {
            const button = new St.Button({style_class: 'rm-menu-button', can_focus: true, accessible_name: name,
                y_align: Clutter.ActorAlign.CENTER, child: new St.Icon({style_class: 'popup-menu-icon', ...icon})});
            button.connect('clicked', run);
            header.add_child(button);
            return button;
        };
        if (findSystemMonitor()) {
            add(_('Open the system monitor'), {gicon: categoryIcon(this._extensionPath, 'processes')}, () => {
                this._menu.close();
                openSystemMonitor();
            });
        }
        this._copyButton = add(_('Copy summary'), {icon_name: 'edit-copy-symbolic'}, () => this._copySummary());
        add(_('Preferences'), {icon_name: 'preferences-system-symbolic'}, () => {
            this._menu.close();
            this._openPreferences();
        });
        return header;
    }

    _copySummary() {
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, buildSummary(this._registry, this._getPrefs()));
        this._copyButton.child.icon_name = 'object-select-symbolic';
        this._clearCopied();
        this._copiedId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, COPIED_MS, () => {
            this._copiedId = 0;
            this._copyButton.child.icon_name = 'edit-copy-symbolic';
            return GLib.SOURCE_REMOVE;
        });
    }

    _clearCopied() {
        if (this._copiedId)
            GLib.source_remove(this._copiedId);
        this._copiedId = 0;
    }

    /** The sources changed. A closed menu is rebuilt only when it is opened again. */
    invalidate() {
        this._stale = true;
        if (this._menu.isOpen)
            this.opened();
    }

    opened() {
        this.prepare();
        this.refresh();
    }

    /** Build the cards if needed; done when the pointer arrives, the click only has to show them. */
    prepare() {
        if (this._stale || this._wide !== this._monitorIsWide())
            this._rebuild();
    }

    _rebuild() {
        this._stale = false;
        this._pending = []; // the old cards are gone
        this._list.destroy_all_children();
        const prefs = this._getPrefs();
        this._wide = this._monitorIsWide();
        if (this._wide)
            this._actor.remove_style_class_name('rm-narrow');
        else
            this._actor.add_style_class_name('rm-narrow');
        const hidden = new Set(this._registry.hiddenIds);
        const sources = this._registry.listSources().filter(s => s.state !== 'gone' || s.readings.length);
        this._cards = buildCards({
            registry: this._registry, history: this._history, extensionPath: this._extensionPath,
            expanded: this._expanded, scrollView: this._scrollView, sources, visible: id => !hidden.has(id), wide: this._wide,
        });
        if (prefs.showProcesses && sources.some(s => s.category === 'processes'))
            this._cards.push(processCard(this._registry));
        this._place(prefs);
    }

    _monitorIsWide() {
        const monitor = Main.layoutManager.findMonitorForActor(this._menu.sourceActor) ?? Main.layoutManager.primaryMonitor;
        const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
        return !monitor || monitor.width / scaleFactor >= WIDE_MENU_PX;
    }

    _place(prefs) {
        const board = row('rm-columns', {x_expand: true});
        board.layout_manager.homogeneous = true;
        for (const card of this._cards.filter(c => c.fullWidth))
            this._list.add_child(card.actor);
        this._list.add_child(board);
        const cards = this._cards.filter(c => !c.fullWidth);
        const heights = cards.map(card => {
            board.add_child(card.actor); // only measured here: the style needs the stage
            card.refresh(prefs); // empty lines are hidden, which changes the height
            card.actor.ensure_style(); // fonts are otherwise applied only once the menu shows
            return card.actor.get_preferred_height(-1)[1];
        });
        board.remove_all_children();
        for (const indexes of balanceColumns(heights, this._wide ? 2 : 1)) {
            const side = column('rm-cards-column', {x_expand: true});
            indexes.forEach(i => side.add_child(cards[i].actor));
            board.add_child(side);
        }
    }

    refresh() {
        const prefs = this._getPrefs();
        const minutes = DEFAULT_CAPACITY * prefs.interval / 60;
        setText(this._period, _('last %s min').replace('%s', () => formatNumber(minutes, Number.isInteger(minutes) ? 0 : 1)));
        this._pending = [...this._cards];
        if (!this._laterId)
            this._laterId = this._laters.add(Meta.LaterType.BEFORE_REDRAW, () => this._refreshPending());
    }

    get _laters() {
        return global.compositor.get_laters();
    }

    /** New values for a few cards per frame: all of them at once would hold the Shell for a whole one. */
    _refreshPending() {
        const prefs = this._getPrefs();
        const until = GLib.get_monotonic_time() + FRAME_BUDGET_US;
        do
            this._pending.shift()?.refresh(prefs);
        while (this._pending.length && GLib.get_monotonic_time() < until);
        if (this._pending.length)
            return GLib.SOURCE_CONTINUE;
        this._laterId = 0;
        return GLib.SOURCE_REMOVE;
    }

    destroy() {
        if (this._laterId)
            this._laters.remove(this._laterId);
        this._laterId = 0;
        this._pending = [];
        this._clearCopied();
        this._cards = [];
        this._actor.destroy();
        this._menu = null;
        this._registry = null;
        this._history = null;
    }
}
