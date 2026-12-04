// Details menu: every reading grouped by category, top processes and a
// shortcut to the preferences (US3, FR-005).
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {_} from '../../core/i18n.js';
import {CATEGORY_ORDER} from '../../core/registry.js';
import {CategorySection} from './categorySection.js';
import {ProcessSection} from './processSection.js';

export class DetailsMenu {
    constructor({menu, registry, getPrefs, extensionPath, openPreferences}) {
        this._menu = menu;
        this._registry = registry;
        this._getPrefs = getPrefs;
        this._extensionPath = extensionPath;
        this._openPreferences = openPreferences;
        this._sections = [];
        this._processes = null;
    }

    rebuild() {
        this._clear();
        const prefs = this._getPrefs();
        const hidden = new Set(this._registry.hiddenIds);
        const sources = this._registry.listSources().filter(s => s.state !== 'gone' || s.readings.length);
        for (const category of CATEGORY_ORDER) {
            if (category === 'processes')
                continue;
            const list = sources.filter(s => s.category === category);
            if (!list.length)
                continue;
            const section = new CategorySection({category, sources: list, registry: this._registry, hidden,
                extensionPath: this._extensionPath});
            if (section.isEmpty) {
                section.destroy();
                continue;
            }
            this._sections.push(section);
            this._menu.addMenuItem(section.item);
        }
        if (prefs.showProcesses && sources.some(s => s.category === 'processes')) {
            this._processes = new ProcessSection({registry: this._registry, extensionPath: this._extensionPath});
            this._menu.addMenuItem(this._processes.item);
        }
        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const prefsItem = new PopupMenu.PopupMenuItem(_('Preferences'));
        prefsItem.connect('activate', () => this._openPreferences());
        this._menu.addMenuItem(prefsItem);
        this.refresh();
    }

    refresh() {
        const prefs = this._getPrefs();
        for (const s of this._sections)
            s.refresh(prefs);
        this._processes?.refresh(prefs);
    }

    _clear() {
        for (const s of this._sections)
            s.destroy();
        this._sections = [];
        this._processes?.destroy();
        this._processes = null;
        this._menu.removeAll();
    }

    destroy() {
        this._clear();
        this._menu = null;
        this._registry = null;
    }
}
