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
import {buildGeneralPage} from './src/prefs/generalPage.js';
import {buildAboutPage} from './src/prefs/aboutPage.js';
import {setLanguage} from './src/core/i18n.js';

export default class ResourceMonitorPreferences extends ExtensionPreferences {
    async fillPreferencesWindow(window) {
        const settings = this.getSettings();
        // Interface language (setting `language`) before anything is labelled.
        await setLanguage(settings.get_string('language'), this.path);
        const registry = new Registry({providers: createProviders(createIo({root: '/'}))});
        await registry.discoverAll();
        registry.setAliases(settings.get_value('sensor-aliases').deepUnpack());
        const aliasId = settings.connect('changed::sensor-aliases',
            () => registry.setAliases(settings.get_value('sensor-aliases').deepUnpack()));

        // Make the extension's own symbolic icons (icons/rm-*-symbolic.svg) available by name.
        const display = Gdk.Display.get_default();
        if (display)
            Gtk.IconTheme.get_for_display(display).add_search_path(`${this.path}/icons`);

        const ctx = {settings, registry, window, metadata: this.metadata};
        const builders = [
            ['panel', buildPanelPage],
            ['sensors', buildSensorsPage],
            ['general', buildGeneralPage],
            ['about', buildAboutPage],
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
        window.set_default_size(640, 720);
        window.search_enabled = true;
        addPages();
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
            registry.destroy(); // no helper process is ever started here, but be tidy
            return false;
        });
    }
}
