// GNOME Shell entry point. Nothing runs at module load: everything is created in
// enable() and torn down in disable() (constitution I).
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {Controller} from './src/core/controller.js';
import {Indicator} from './src/ui/indicator.js';

export default class ResourceMonitorExtension extends Extension {
    enable() {
        this._controller = new Controller({
            settings: this.getSettings(),
            extensionPath: this.path,
            createIndicator: ctx => new Indicator({
                ...ctx,
                uuid: this.uuid,
                extensionPath: this.path,
                openPreferences: () => this.openPreferences(),
            }),
        });
    }

    disable() {
        this._controller?.destroy();
        this._controller = null;
    }
}
