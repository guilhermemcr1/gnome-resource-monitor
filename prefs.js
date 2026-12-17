// Preferences window (separate process; constitution I/IV: writes GSettings only and
// imports nothing from src/ui/ or the Shell). Providers are used only for discover().
import Gdk from 'gi://Gdk';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import {createIo} from './src/core/io.js';
import {Registry} from './src/core/registry.js';
import {createProviders} from './src/providers/index.js';
import {buildPanelPage} from './src/prefs/panelPage.js';
import {buildSensorsPage} from './src/prefs/sensorsPage.js';
import {buildMenuPage} from './src/prefs/menuPage.js';
import {buildColorsPage} from './src/prefs/colorsPage.js';
import {buildPingPage} from './src/prefs/pingPage.js';
import {buildGeneralPage} from './src/prefs/generalPage.js';
import {tabsAtBottom} from './src/prefs/common.js';
import {readPingConfig} from './src/core/pingConfig.js';
import {setLanguage} from './src/core/i18n.js';

export default class ResourceMonitorPreferences extends ExtensionPreferences {
    async fillPreferencesWindow(window) {
        const settings = this.getSettings();
        // Interface language (setting `language`) before anything is labelled.
        await setLanguage(settings.get_string('language'), this.path);
        const registry = new Registry({providers: createProviders(createIo({root: '/'}))});
        registry.configurePing(readPingConfig(settings));
        await registry.discoverAll();
        registry.setAliases(settings.get_value('sensor-aliases').deepUnpack());
        const aliasId = settings.connect('changed::sensor-aliases',
            () => registry.setAliases(settings.get_value('sensor-aliases').deepUnpack()));

        // Make the extension's own symbolic icons (icons/rm-*-symbolic.svg) available by name.
        const display = Gdk.Display.get_default();
        if (display)
            Gtk.IconTheme.get_for_display(display).add_search_path(`${this.path}/icons`);

        // Pages that list readings refresh when the sources change (an address to ping was edited).
        const listeners = new Set();
        const onSourcesChanged = (page, refresh) => {
            listeners.add(refresh);
            page.connect('destroy', () => listeners.delete(refresh));
        };
        const pingId = settings.connect('changed::ping-targets', () => {
            registry.configurePing(readPingConfig(settings));
            registry.discoverAll()
                .then(() => listeners.forEach(refresh => refresh()))
                .catch(e => logError(e, 'resource-monitor: ping change failed'));
        });

        const ctx = {settings, registry, window, metadata: this.metadata, onSourcesChanged};
        const builders = [
            ['panel', buildPanelPage],
            ['menu', buildMenuPage],
            ['colors', buildColorsPage],
            ['ping', buildPingPage],
            ['sensors', buildSensorsPage],
            ['general', buildGeneralPage],
        ];
        let pages = [];
        const addPages = () => {
            pages = builders.map(([name, build]) => {
                const page = build(ctx);
                page.name = name;
                window.add(page);
                return page;
            });
        };
        window.set_default_size(700, 760);
        window.search_enabled = true;
        addPages();
        tabsAtBottom(window);
        // GTK focuses the first field on open (the size spin row, with its text selected);
        // start with nothing focused so typing cannot change a value by accident.
        const mapId = window.connect('map', () => {
            window.disconnect(mapId);
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                window.set_focus(null);
                return GLib.SOURCE_REMOVE;
            });
        });

        // Language changed: relabel the readings and rebuild every page in place.
        let rebuilding = false;
        const rebuild = async () => {
            if (rebuilding)
                return;
            rebuilding = true;
            try {
                await setLanguage(settings.get_string('language'), this.path);
                await registry.discoverAll();
                const visible = window.visible_page_name;
                for (const page of pages) {
                    window.remove(page);
                    page.run_dispose(); // emits 'destroy': pages disconnect their settings handlers
                }
                addPages();
                window.visible_page_name = visible;
            } finally {
                rebuilding = false;
            }
        };
        const languageId = settings.connect('changed::language', () => {
            // after the combo's own signal handler has returned
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                rebuild().catch(e => logError(e, 'resource-monitor: language change failed'));
                return GLib.SOURCE_REMOVE;
            });
        });

        window.connect('close-request', () => {
            settings.disconnect(aliasId);
            settings.disconnect(languageId);
            settings.disconnect(pingId);
            registry.destroy(); // no helper process is ever started here, but be tidy
            return false;
        });
    }
}
