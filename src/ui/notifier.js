// Shows the extension's alerts as GNOME notifications, under its own name and icon.
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import {categoryIcon} from './icons.js';

export class Notifier {
    constructor({name, extensionPath}) {
        this._name = name;
        this._icon = categoryIcon(extensionPath, 'processes');
        this._source = null;
    }

    show({title, body}) {
        if (!this._source) {
            this._source = new MessageTray.Source({title: this._name, icon: this._icon});
            this._source.connect('destroy', () => {
                this._source = null;
            });
            Main.messageTray.add(this._source);
        }
        this._source.addNotification(new MessageTray.Notification({
            source: this._source, title, body, gicon: this._icon,
        }));
    }

    destroy() {
        this._source?.destroy();
        this._source = null;
    }
}
