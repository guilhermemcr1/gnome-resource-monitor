// GNOME Shell entry point. Nothing runs at module load: everything is created in
// enable() and torn down in disable() (constitution I).
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {Controller} from './src/core/controller.js';
import {AlertTracker} from './src/core/alerts.js';
import {Indicator} from './src/ui/indicator.js';
import {Notifier} from './src/ui/notifier.js';

const PREFS_APP = 'org.gnome.Shell.Extensions'; // process that shows every extension's preferences

export default class ResourceMonitorExtension extends Extension {
    enable() {
        // Kept after disable(): the Shell disables extensions on the lock screen, and an alert
        // already shown must not come back at every unlock. Plain numbers, nothing running.
        this._alerts ??= new AlertTracker();
        this._notifier = new Notifier({name: this.metadata.name, extensionPath: this.path});
        this._controller = new Controller({
            settings: this.getSettings(),
            extensionPath: this.path,
            alerts: this._alerts,
            notify: text => this._notifier.show(text),
            createIndicator: ctx => new Indicator({
                ...ctx,
                uuid: this.uuid,
                extensionPath: this.path,
                openPreferences: () => this._showPreferences(),
            }),
        });
    }

    /** The Shell refuses to open a second preferences window: raise ours if it is open. */
    _showPreferences() {
        const open = global.get_window_actors().map(actor => actor.meta_window)
            .find(w => w.get_wm_class() === PREFS_APP && w.get_title() === this.metadata.name); // titled after the extension
        if (open)
            Main.activateWindow(open);
        else
            this.openPreferences();
    }

    disable() {
        this._controller?.destroy();
        this._controller = null;
        this._notifier?.destroy();
        this._notifier = null;
    }
}
