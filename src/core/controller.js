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
import {HistoryStore, DEFAULT_CAPACITY} from './history.js';
import {readLevelPrefs} from './levels.js';
import {AlertTracker, alertIds, alertText} from './alerts.js';
import {readPingConfig} from './pingConfig.js';
import {CPU_CORES_USAGE, CPU_TEMP} from './ids.js';

// Cheap readings (a few /proc and /sys files) whose history is kept for the menu graphs.
// The GPU is left out on purpose: reading it all the time would keep a discrete GPU awake.
const HISTORY_IDS = ['cpu/total/usage', CPU_CORES_USAGE, 'memory/ram/percent', 'memory/swap/percent', CPU_TEMP,
    'net/total/rxtx', 'disk/total/read', 'disk/total/write'];
const SECOND_SAMPLE_MS = 400;

const now = () => ({mono: GLib.get_monotonic_time(), real: GLib.get_real_time()});

export class Controller {
    /**
     * @param {{settings: Gio.Settings, createIndicator: (ctx: object) => object, extensionPath?: string,
     *          notify?: (text: {title: string, body: string}) => void, alerts?: AlertTracker}} opts
     */
    constructor({settings, createIndicator, extensionPath = '', notify = () => {}, alerts = new AlertTracker()}) {
        this._settings = settings;
        this._notify = notify;
        this._secondSampleId = 0;
        this._extensionPath = extensionPath;
        this._createIndicator = createIndicator;
        this._cancellable = new Gio.Cancellable();
        this._destroyed = false;
        this._registry = new Registry({providers: createProviders(createIo())});
        this._registry.setInterval(settings.get_double('update-interval'));
        this._registry.configurePing(readPingConfig(settings));
        this._history = new HistoryStore(this._registry);
        this._alerts = alerts;
        this._alerts.resume();
        this._scheduler = new Scheduler({
            interval: settings.get_double('update-interval'),
            onTick: n => this._registry.cycle(n, this._cancellable),
            onResume: () => this._registry.resetBaselines(),
        });
        this._indicator = null;
        this._prefs = null;
        this._alertIds = [];

        this._registryIds = [
            this._registry.connect('updated', () => {
                if (this._scheduler.scheduledCycle)
                    this._history.record(); // before the refresh, so graphs include this sample
                this._checkAlerts();
                this._indicator?.refresh();
            }),
            this._registry.connect('first-reading', () => this._tickSoon()),
            this._registry.connect('sources-changed', () => {
                this._updateBackground();
                this._indicator?.sourcesChanged();
            }),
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
            interval: s.get_double('update-interval'),
            showProcesses: s.get_boolean('show-processes'),
            scale: s.get_double('panel-scale'),
            compactPanel: s.get_boolean('panel-compact'),
            ...readLevelPrefs(s),
        };
    }

    /** Readings needed with the menu closed: history, pings and enabled alerts. */
    _updateBackground() {
        const s = this._settings;
        this._alertIds = s.get_boolean('alerts-enabled') ? alertIds(this._registry, s.get_strv('alert-groups')) : [];
        const pings = this._registry.listSources().filter(src => src.category === 'ping').map(src => `${src.id}/last`);
        const graphs = [...s.get_boolean('menu-history') ? HISTORY_IDS : [], ...pings];
        this._history.track(graphs);
        // one sample per probe, over the same period as the other graphs; at most one probe
        // per cycle is recorded, so a faster ping does not get more room than that
        const probes = DEFAULT_CAPACITY * s.get_double('update-interval') / s.get_int('ping-interval');
        this._history.setCapacity(pings, Math.min(DEFAULT_CAPACITY, Math.max(2, Math.round(probes))));
        this._registry.setBackground([...graphs, ...this._alertIds]);
    }

    _checkAlerts() {
        if (!this._alertIds.length)
            return;
        const entries = this._alertIds.map(id => ({id, reading: this._registry.getReading(id)}));
        const due = this._alerts.update(entries, {
            limits: this._prefs.limits,
            durationUs: this._settings.get_int('alert-duration') * 1e6,
            nowUs: GLib.get_monotonic_time(),
        });
        for (const alert of due)
            this._notify(alertText(this._registry, alert, this._prefs));
    }

    async _applyPing() {
        this._registry.configurePing(readPingConfig(this._settings));
        await this._registry.discoverAll(now(), this._cancellable);
        if (this._destroyed)
            return;
        this._updateBackground(); // ping history follows the ping interval
        if (!this._destroyed)
            this._tickSoon();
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
        this._updateBackground();
    }

    _buildIndicator() {
        this._indicator?.destroy();
        this._indicator = this._createIndicator({
            registry: this._registry,
            history: this._history,
            getPrefs: () => this._prefs,
            getItems: () => this._items,
            position: this._settings.get_string('panel-position'),
            index: this._settings.get_int('panel-index'),
            onMenuOpen: open => this._onMenuOpen(open),
        });
        const built = this._indicator;
        // at the end of a session the Shell destroys the top bar without disabling extensions
        built.connect('destroy', () => {
            if (this._indicator === built)
                this._indicator = null;
        });
        built.rebuild();
    }

    _onSettingChanged(key) {
        switch (key) {
        case 'update-interval':
            this._scheduler.setInterval(this._settings.get_double('update-interval'));
            this._registry.setInterval(this._settings.get_double('update-interval'));
            this._readPrefs();
            this._history.clear(); // samples at another pace would distort the graphs
            this._updateBackground();
            this._indicator?.refresh();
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
        case 'panel-compact':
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
        case 'ping-targets':
        case 'ping-interval':
        case 'ping-window':
            this._applyPing().catch(e => logError(e, 'resource-monitor: ping change failed'));
            break;
        case 'menu-history':
        case 'alerts-enabled':
        case 'alert-groups':
            this._alerts.reset();
            this._updateBackground();
            break;
        default:
            this._readPrefs();
            this._indicator?.refresh();
        }
    }

    _onMenuOpen(open) {
        this._registry.setMenuOpen(open);
        this._cancelSecondSample();
        if (!open)
            return;
        this._fillMenu().catch(e => logError(e, 'resource-monitor: menu refresh failed'));
    }

    /** Values of the known sources first, then a full rediscovery (research.md R7 "Rescan"). */
    async _fillMenu() {
        const first = this._scheduler.tick(); // null: a cycle without the menu's readings is running
        await first;
        if (this._destroyed)
            return;
        await this._registry.discoverAll(now(), this._cancellable);
        if (this._destroyed)
            return;
        if (!first)
            this._scheduler.tick();
        this._scheduleSecondSample();
    }

    /** Process usage is a difference between two samples: take the second one right away. */
    _scheduleSecondSample() {
        this._cancelSecondSample();
        if (!this._registry.menuOpen)
            return;
        this._secondSampleId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SECOND_SAMPLE_MS, () => {
            this._secondSampleId = 0;
            this._tickSoon();
            return GLib.SOURCE_REMOVE;
        });
    }

    _cancelSecondSample() {
        if (this._secondSampleId)
            GLib.source_remove(this._secondSampleId);
        this._secondSampleId = 0;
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
        this._cancelSecondSample();
        this._scheduler.destroy();
        if (this._settingsId)
            this._settings.disconnect(this._settingsId);
        this._settingsId = 0;
        for (const id of this._registryIds)
            this._registry.disconnect(id);
        this._registryIds = [];
        this._indicator?.destroy();
        this._indicator = null;
        this._history.destroy();
        this._history = null;
        this._registry.destroy();
        this._registry = null;
        setLanguage('', ''); // back to gettext for anything still holding the module
        this._settings = null;
        this._createIndicator = null;
        this._notify = null;
    }
}
