// "Colors and alerts" page: the three level colors, the limits of each kind of reading and
// the notifications, which use the same "high" limit.
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import Adw from 'gi://Adw';
import {_} from '../core/i18n.js';
import {ALERT_GROUPS} from '../core/alerts.js';
import {LEVELS, LEVEL_GROUPS, levelColor} from '../core/levels.js';
import {clearGroup, colorButton} from './common.js';

const LEVEL_NAMES = {normal: () => _('Normal'), medium: () => _('Medium'), high: () => _('High')};
const GROUP_NAMES = {
    cpu: () => _('Processor'),
    memory: () => _('Memory'),
    gpu: () => _('GPU'),
    temperature: () => _('Temperature'),
    disk: () => _('Disk space'),
    ping: () => _('Ping'),
};
const GROUP_UNITS = {cpu: '%', memory: '%', gpu: '%', temperature: '°C', disk: '%', ping: 'ms'};

function keyRange(settings, key) {
    const [, range] = settings.settings_schema.get_key(key).get_range().recursiveUnpack();
    return {lower: range[0], upper: range[1]};
}

/** One of the two limits of a group, with a dot in the color of its level.
 *  `guard.syncing` is true while the setting changes from outside (an imported preset). */
function limitField(settings, group, level, guard) {
    const key = `${group}-${level}`;
    const box = new Gtk.Box({spacing: 6, valign: Gtk.Align.CENTER, tooltip_text: LEVEL_NAMES[level]()});
    const dot = new Gtk.Label();
    const paint = () => {
        dot.set_markup(`<span foreground="${levelColor(settings, level)}">●</span>`);
    };
    paint();
    const colorId = settings.connect(`changed::color-${level}`, paint);
    box.connect('destroy', () => settings.disconnect(colorId));
    const spin = new Gtk.SpinButton({
        adjustment: new Gtk.Adjustment({...keyRange(settings, key), step_increment: 1, page_increment: 10}),
        width_chars: 4,
    });
    spin.update_property([Gtk.AccessibleProperty.LABEL], [`${GROUP_NAMES[group]()}: ${LEVEL_NAMES[level]()}`]);
    // handlers run in the order they were connected: these two surround the binding's own
    const ids = [settings.connect(`changed::${key}`, () => {
        guard.syncing = true;
    })];
    settings.bind(key, spin, 'value', Gio.SettingsBindFlags.DEFAULT);
    ids.push(settings.connect(`changed::${key}`, () => {
        guard.syncing = false;
    }));
    box.connect('destroy', () => ids.forEach(id => settings.disconnect(id)));
    box.append(dot);
    box.append(spin);
    return {box, spin};
}

function limitRow(settings, group) {
    const row = new Adw.ActionRow({title: GROUP_NAMES[group](), subtitle: GROUP_UNITS[group]});
    const guard = {syncing: false};
    const medium = limitField(settings, group, 'medium', guard);
    const high = limitField(settings, group, 'high', guard);
    // the medium limit stays below the high one while the user edits them; a preset brings
    // both at once, and moving one of them in between would lose the other
    medium.spin.connect('value-changed', () => {
        if (!guard.syncing && medium.spin.value >= high.spin.value)
            high.spin.value = medium.spin.value + 1;
    });
    high.spin.connect('value-changed', () => {
        if (!guard.syncing && high.spin.value <= medium.spin.value)
            medium.spin.value = high.spin.value - 1;
    });
    row.add_suffix(medium.box);
    row.add_suffix(high.box);
    return row;
}

export function buildColorsPage({settings}) {
    const page = new Adw.PreferencesPage({title: _('Colors and alerts'), icon_name: 'color-select-symbolic'});

    const colors = new Adw.PreferencesGroup({title: _('Level colors')});
    const enabled = new Adw.SwitchRow({
        title: _('Color by level'),
        subtitle: _('In the top bar and in the menu. Each item in the top bar can also turn it off.'),
    });
    settings.bind('level-colors', enabled, 'active', Gio.SettingsBindFlags.DEFAULT);
    colors.add(enabled);
    page.add(colors);
    const rows = [];
    let writing = false;
    const rebuild = () => {
        clearGroup(colors, rows);
        for (const level of LEVELS) {
            const key = `color-${level}`;
            const row = new Adw.ActionRow({title: LEVEL_NAMES[level]()});
            const button = colorButton(levelColor(settings, level), color => {
                writing = true;
                settings.set_string(key, color);
                writing = false;
            });
            row.add_suffix(button);
            row.activatable_widget = button;
            settings.bind('level-colors', row, 'sensitive', Gio.SettingsBindFlags.GET);
            colors.add(row);
            rows.push(row);
        }
    };
    const ids = LEVELS.map(level => settings.connect(`changed::color-${level}`, () => !writing && rebuild()));
    page.connect('destroy', () => ids.forEach(id => settings.disconnect(id)));
    rebuild();

    const limits = new Adw.PreferencesGroup({
        title: _('Limits'),
        description: _('From which value each reading becomes medium (first field) and high (second field).'),
    });
    for (const group of LEVEL_GROUPS)
        limits.add(limitRow(settings, group));
    page.add(limits);

    const alerts = new Adw.PreferencesGroup({
        title: _('Alerts'),
        description: _('A notification when a reading stays at the high level, or when an address stops answering to ping.'),
    });
    const notify = new Adw.SwitchRow({title: _('Notify')});
    settings.bind('alerts-enabled', notify, 'active', Gio.SettingsBindFlags.DEFAULT);
    alerts.add(notify);
    const duration = new Adw.SpinRow({
        title: _('After'),
        subtitle: _('Seconds in a row at the high level'),
        adjustment: new Gtk.Adjustment({...keyRange(settings, 'alert-duration'), step_increment: 5, page_increment: 30}),
    });
    settings.bind('alert-duration', duration, 'value', Gio.SettingsBindFlags.DEFAULT);
    const groupRows = ALERT_GROUPS.map(group => {
        const row = new Adw.SwitchRow({title: GROUP_NAMES[group]()});
        const sync = () => {
            row.active = settings.get_strv('alert-groups').includes(group);
        };
        sync();
        row.connect('notify::active', () => {
            const others = settings.get_strv('alert-groups').filter(g => g !== group);
            const next = row.active ? [...others, group] : others;
            if (next.length !== settings.get_strv('alert-groups').length)
                settings.set_strv('alert-groups', next);
        });
        const id = settings.connect('changed::alert-groups', sync);
        row.connect('destroy', () => settings.disconnect(id));
        return row;
    });
    for (const row of [duration, ...groupRows]) {
        settings.bind('alerts-enabled', row, 'sensitive', Gio.SettingsBindFlags.GET);
        alerts.add(row);
    }
    page.add(alerts);
    return page;
}
