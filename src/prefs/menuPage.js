// "Menu" page: what the menu shows and the color of each graph.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Adw from 'gi://Adw';
import {_} from '../core/i18n.js';
import {readLevelPrefs} from '../core/levels.js';
import {clearGroup, colorButton} from './common.js';

const GRAPHS = {
    cpu: () => _('Processor'),
    memory: () => _('RAM'),
    swap: () => _('Swap'),
    gpu: () => _('GPU'),
    temperature: () => _('Temperature'),
    download: () => _('Download'),
    upload: () => _('Upload'),
    ping: () => _('Ping'),
    read: () => _('Disk read'),
    write: () => _('Disk write'),
    disk: () => _('Disk space'),
    battery: () => _('Battery'),
};

export function buildMenuPage({settings}) {
    const page = new Adw.PreferencesPage({title: _('Menu'), icon_name: 'open-menu-symbolic'});

    const content = new Adw.PreferencesGroup({title: _('Content')});
    const history = new Adw.SwitchRow({
        title: _('Keep the history with the menu closed'),
        subtitle: _('Graphs are already filled when the menu opens. The GPU is only read while it is shown, so that it can sleep.'),
    });
    settings.bind('menu-history', history, 'active', Gio.SettingsBindFlags.DEFAULT);
    const processes = new Adw.SwitchRow({
        title: _('Show processes in the menu'),
        subtitle: _('Top 5 by CPU and by memory, read only while the menu is open'),
    });
    settings.bind('show-processes', processes, 'active', Gio.SettingsBindFlags.DEFAULT);
    content.add(history);
    content.add(processes);
    page.add(content);

    const colors = new Adw.PreferencesGroup({
        title: _('Graph colors'),
        description: _('Used at the normal level. The medium and high colors are in “Colors and alerts”.'),
    });
    const reset = new Gtk.Button({label: _('Restore colors'), css_classes: ['flat'], valign: Gtk.Align.CENTER});
    reset.connect('clicked', () => settings.reset('graph-colors'));
    colors.set_header_suffix(reset);
    page.add(colors);

    const rows = [];
    let writing = false;
    const pick = (key, color) => {
        writing = true;
        const custom = settings.get_value('graph-colors').deepUnpack();
        settings.set_value('graph-colors', new GLib.Variant('a{ss}', {...custom, [key]: color}));
        writing = false;
        reset.sensitive = true;
    };
    const rebuild = () => {
        clearGroup(colors, rows);
        const {graphColors} = readLevelPrefs(settings);
        for (const [key, title] of Object.entries(GRAPHS)) {
            const row = new Adw.ActionRow({title: title()});
            const button = colorButton(graphColors[key], color => pick(key, color));
            row.add_suffix(button);
            row.activatable_widget = button;
            colors.add(row);
            rows.push(row);
        }
        reset.sensitive = settings.get_user_value('graph-colors') !== null;
    };
    const id = settings.connect('changed::graph-colors', () => !writing && rebuild());
    page.connect('destroy', () => settings.disconnect(id));
    rebuild();
    return page;
}
