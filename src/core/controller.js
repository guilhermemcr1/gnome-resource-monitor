// Wires settings ↔ registry ↔ scheduler ↔ indicator and owns every cleanup
// (constitution I). The indicator is injected so src/core never imports Shell UI.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {createIo} from './io.js';
import {Registry} from './registry.js';
import {Scheduler} from './scheduler.js';
import {readItems} from './panelItems.js';
import {createProviders} from '../providers/index.js';
import {setLanguage} from './i18n.js';

const now = () => ({mono: GLib.get_monotonic_time(), real: GLib.get_real_time()});

export class Controller {
    /**
     * @param {{settings: Gio.Settings, createIndicator: (ctx: object) => object, extensionPath?: string}} opts
     */
    constructor({settings, createIndicator, extensionPath = ''}) {
        this._settings = settings;
        this._extensionPath = extensionPath;
        this._createIndicator = createIndicator;
        this._cancellable = new Gio.Cancellable();
        this._destroyed = false;
        this._registry = new Registry({providers: createProviders(createIo())});
        this._registry.setInterval(settings.get_double('update-interval'));
        this._scheduler = new Scheduler({
            interval: settings.get_double('update-interval'),
            onTick: n => this._registry.cycle(n, this._cancellable),
            onResume: () => this._registry.resetBaselines(),
        });
        this._indicator = null;
        this._prefs = null;

        this._registryIds = [
            this._registry.connect('updated', () => this._indicator?.refresh()),
            this._registry.connect('sources-changed', () => this._indicator?.sourcesChanged()),
        ];
        this._settingsId = settings.connect('changed', (_s, key) => this._onSettingChanged(key));

        this._readPrefs();
        this._applyRegistryConfig();
        this._buildIndicator();

        this._start().catch(e => logError(e, 'resource-monitor: start failed'));
    }

    async _start() {
        // Interface language first, so discovered labels and the menu use it.
        const language = this._settings.get_string('language');
        if (language) {
            await setLanguage(language, this._extensionPath);
            if (this._destroyed)
                return;
            this._buildIndicator();
        }
        await this._registry.discoverAll(now(), this._cancellable);
        if (this._destroyed)
            return;
        this._indicator?.rebuild();
        this._scheduler.start();
    }

    async _applyLanguage() {
        await setLanguage(this._settings.get_string('language'), this._extensionPath);
        if (this._destroyed)
            return;
        await this._registry.discoverAll(now(), this._cancellable); // labels are translated at discovery
        if (this._destroyed)
            return;
        this._buildIndicator(); // menu titles, categories and names
        this._tickSoon();
    }

    get prefs() {
        return this._prefs;
    }

    _readPrefs() {
        const s = this._settings;
        this._prefs = {
            temperatureUnit: s.get_string('temperature-unit'),
            networkUnit: s.get_string('network-unit'),
            decimals: s.get_int('decimal-places'),
            showProcesses: s.get_boolean('show-processes'),
            scale: s.get_double('panel-scale'),
        };
    }

    _applyRegistryConfig() {
        const s = this._settings;
        this._items = readItems(s);
        this._registry.setPinned(this._items.map(i => i.id));
        const hidden = s.get_strv('hidden-readings');
        if (!s.get_boolean('show-processes'))
            hidden.push('processes/top');
        this._registry.setHidden(hidden);
        this._registry.setAliases(s.get_value('sensor-aliases').recursiveUnpack());
    }

    _buildIndicator() {
        this._indicator?.destroy();
        this._indicator = this._createIndicator({
            registry: this._registry,
            getPrefs: () => this._prefs,
            getItems: () => this._items,
            position: this._settings.get_string('panel-position'),
            index: this._settings.get_int('panel-index'),
            onMenuOpen: open => this._onMenuOpen(open),
        });
        this._indicator.rebuild();
    }

    _onSettingChanged(key) {
        switch (key) {
        case 'update-interval':
            this._scheduler.setInterval(this._settings.get_double('update-interval'));
            this._registry.setInterval(this._settings.get_double('update-interval'));
            this._indicator?.rebuild(); // graph history restarts (spec edge case)
            break;
        case 'panel-position':
        case 'panel-index':
            this._buildIndicator();
            break;
        case 'panel-items':
            this._applyRegistryConfig();
            this._indicator?.rebuild();
            this._tickSoon();
            break;
        case 'language':
            this._applyLanguage().catch(e => logError(e, 'resource-monitor: language change failed'));
            break;
        case 'panel-scale':
            this._readPrefs();
            this._indicator?.rebuild(); // new sizes and re-measured widths
            break;
        case 'hidden-readings':
        case 'sensor-aliases':
        case 'show-processes':
            this._readPrefs();
            this._applyRegistryConfig();
            this._indicator?.sourcesChanged();
            this._indicator?.refresh();
            break;
        default:
            this._readPrefs();
            this._indicator?.refresh();
        }
    }

    _onMenuOpen(open) {
        this._registry.setMenuOpen(open);
        if (!open)
            return;
        // Full rediscovery on menu open (research.md R7 "Rescan"), then collect right away.
        this._registry.discoverAll(now(), this._cancellable)
            .then(() => !this._destroyed && this._scheduler.tick())
            .catch(e => logError(e, 'resource-monitor: menu refresh failed'));
    }

    _tickSoon() {
        if (!this._destroyed)
            this._scheduler.tick();
    }

    destroy() {
        if (this._destroyed)
            return;
        this._destroyed = true;
        this._cancellable.cancel();
        this._scheduler.destroy();
        if (this._settingsId)
            this._settings.disconnect(this._settingsId);
        this._settingsId = 0;
        for (const id of this._registryIds)
            this._registry.disconnect(id);
        this._registryIds = [];
        this._indicator?.destroy();
        this._indicator = null;
        this._registry.destroy();
        this._registry = null;
        setLanguage('', ''); // back to gettext for anything still holding the module
        this._settings = null;
        this._createIndicator = null;
    }
}
