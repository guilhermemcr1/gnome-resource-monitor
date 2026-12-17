// "Network" page: the addresses to ping, which reading of each one goes to the top bar, and
// the interval and averaging window shared by all of them.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Adw from 'gi://Adw';
import {_} from '../core/i18n.js';
import * as items from '../core/panelItems.js';
import {readPingConfig, writePingTargets} from '../core/pingConfig.js';
import {validHost} from '../providers/ping/parse.js';
import {clearGroup, iconButton} from './common.js';

const METRICS = [null, 'last', 'avg', 'loss'];

export function buildPingPage({settings, window}) {
    const page = new Adw.PreferencesPage({title: _('Network'), icon_name: 'rm-ping-symbolic'});
    const targets = () => readPingConfig(settings).targets;

    const list = new Adw.PreferencesGroup({
        title: _('Addresses'),
        description: _('The extension only uses the network to ping the addresses listed here.'),
    });
    const add = new Gtk.Button({
        child: new Adw.ButtonContent({icon_name: 'list-add-symbolic', label: _('Add')}),
        css_classes: ['flat'], valign: Gtk.Align.CENTER,
    });
    add.connect('clicked', () => openTargetDialog(null));
    list.set_header_suffix(add);
    page.add(list);

    if (!GLib.find_program_in_path('ping')) {
        const missing = new Adw.PreferencesGroup();
        missing.add(new Adw.ActionRow({
            title: _('The “ping” program was not found'),
            subtitle: _('Install the iputils package to use this monitor.'),
            css_classes: ['warning'],
        }));
        page.add(missing);
    }

    const timing = new Adw.PreferencesGroup({title: _('Measurement')});
    const interval = new Adw.SpinRow({
        title: _('Interval between pings'),
        subtitle: _('In seconds (1–60)'),
        adjustment: new Gtk.Adjustment({lower: 1, upper: 60, step_increment: 1, page_increment: 5}),
    });
    settings.bind('ping-interval', interval, 'value', Gio.SettingsBindFlags.DEFAULT);
    const span = new Adw.SpinRow({
        title: _('Average over the last'),
        subtitle: _('Seconds used for the average and the packet loss (10–3600)'),
        adjustment: new Gtk.Adjustment({lower: 10, upper: 3600, step_increment: 10, page_increment: 60}),
    });
    settings.bind('ping-window', span, 'value', Gio.SettingsBindFlags.DEFAULT);
    timing.add(interval);
    timing.add(span);
    page.add(timing);

    const rows = [];

    function targetRow({host, name}) {
        const row = new Adw.ExpanderRow({title: name || host, subtitle: name ? host : '', use_markup: false, expanded: true});
        const actions = new Gtk.Box({spacing: 6, valign: Gtk.Align.CENTER});
        actions.append(iconButton('document-edit-symbolic', _('Edit'), () => openTargetDialog(host)));
        actions.append(iconButton('user-trash-symbolic', _('Remove'), () => {
            items.writeItems(settings, items.setPingMetric(items.readItems(settings), host, null));
            writePingTargets(settings, targets().filter(t => t.host !== host));
        }));
        row.add_suffix(actions);
        const shown = new Adw.ComboRow({
            title: _('Show in the top bar'),
            model: Gtk.StringList.new([_('Nothing'), _('Last ping'), _('Average ping'), _('Packet loss')]),
            selected: METRICS.indexOf(items.pingMetric(items.readItems(settings), host)),
        });
        shown.connect('notify::selected', () => {
            const current = items.readItems(settings);
            const metric = METRICS[shown.selected] ?? null;
            if (metric !== items.pingMetric(current, host))
                items.writeItems(settings, items.setPingMetric(current, host, metric));
        });
        const id = settings.connect('changed::panel-items', () => {
            shown.selected = METRICS.indexOf(items.pingMetric(items.readItems(settings), host));
        });
        shown.connect('destroy', () => settings.disconnect(id));
        row.add_row(shown);
        return row;
    }

    /** Add an address, or edit one (its place in the top bar follows a changed address). */
    function openTargetDialog(host) {
        const current = targets().find(t => t.host === host) ?? {host: '', name: ''};
        const dialog = new Adw.AlertDialog({
            heading: host ? _('Edit address') : _('Add address'),
            body: _('A host name or an IP address, for example 1.1.1.1 or your router.'),
        });
        const fields = new Adw.PreferencesGroup();
        const address = new Adw.EntryRow({title: _('Address'), text: current.host, activates_default: true});
        const name = new Adw.EntryRow({title: _('Name (optional)'), text: current.name, activates_default: true});
        fields.add(address);
        fields.add(name);
        dialog.set_extra_child(fields);
        dialog.add_response('cancel', _('Cancel'));
        dialog.add_response('save', host ? _('Save') : _('Add'));
        dialog.set_response_appearance('save', Adw.ResponseAppearance.SUGGESTED);
        dialog.set_default_response('save');
        dialog.set_close_response('cancel');
        const check = () => {
            const text = address.text.trim();
            const repeated = text !== host && targets().some(t => t.host === text);
            const accepted = validHost(text) && !repeated;
            dialog.set_response_enabled('save', accepted);
            if (text && !accepted)
                address.add_css_class('error');
            else
                address.remove_css_class('error');
        };
        address.connect('changed', check);
        check();
        dialog.connect('response', (_d, response) => {
            if (response !== 'save')
                return;
            const next = {host: address.text.trim(), name: name.text.trim()};
            const all = targets();
            writePingTargets(settings, host ? all.map(t => (t.host === host ? next : t)) : [...all, next]);
            if (host && host !== next.host) {
                const prefix = `ping/${host}/`;
                items.writeItems(settings, items.readItems(settings).map(i =>
                    (i.id.startsWith(prefix) ? {...i, id: `ping/${next.host}/${i.id.slice(prefix.length)}`} : i)));
            }
        });
        dialog.present(window);
        address.grab_focus();
    }

    function rebuild() {
        clearGroup(list, rows);
        const all = targets();
        if (!all.length) {
            const empty = new Adw.ActionRow({
                title: _('No address yet'),
                subtitle: _('Add one to see its response time in the menu and, if you want, in the top bar.'),
            });
            list.add(empty);
            rows.push(empty);
        }
        for (const target of all) {
            const row = targetRow(target);
            list.add(row);
            rows.push(row);
        }
    }

    const id = settings.connect('changed::ping-targets', rebuild);
    page.connect('destroy', () => settings.disconnect(id));
    rebuild();
    return page;
}
