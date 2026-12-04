// "Preset" group of the General page: export the settings to a JSON file and import them
// back (src/core/preset.js). Files are written/read asynchronously (constitution II).
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Adw from 'gi://Adw';
import {_} from '../core/i18n.js';
import {exportPreset, parsePreset, importPreset, PresetError} from '../core/preset.js';

Gio._promisify(Gtk.FileDialog.prototype, 'save', 'save_finish');
Gio._promisify(Gtk.FileDialog.prototype, 'open', 'open_finish');
Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');
Gio._promisify(Gio.File.prototype, 'load_contents_async', 'load_contents_finish');

const isDismissed = e => e instanceof GLib.Error && e.matches(Gtk.DialogError, Gtk.DialogError.DISMISSED);

function fileDialog(title) {
    const filter = new Gtk.FileFilter({name: _('Preset (JSON)')});
    filter.add_pattern('*.json');
    filter.add_mime_type('application/json');
    const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
    filters.append(filter);
    return new Gtk.FileDialog({title, modal: true, filters, default_filter: filter});
}

function toast(window, title) {
    window.add_toast(new Adw.Toast({title, timeout: 4}));
}

async function doExport(settings, window, version) {
    const dialog = fileDialog(_('Export preset'));
    dialog.initial_name = 'resource-monitor-preset.json';
    let file;
    try {
        file = await dialog.save(window, null);
    } catch (e) {
        if (!isDismissed(e))
            throw e;
        return;
    }
    const text = `${JSON.stringify(exportPreset(settings, {extensionVersion: version}), null, 2)}\n`;
    await file.replace_contents_bytes_async(new GLib.Bytes(new TextEncoder().encode(text)), null, false,
        Gio.FileCreateFlags.REPLACE_DESTINATION, null);
    toast(window, _('Preset exported: %s').replace('%s', file.get_basename()));
}

async function doImport(settings, window) {
    let file;
    try {
        file = await fileDialog(_('Import preset')).open(window, null);
    } catch (e) {
        if (!isDismissed(e))
            throw e;
        return;
    }
    const [bytes] = await file.load_contents_async(null);
    let data;
    try {
        data = parsePreset(new TextDecoder().decode(bytes));
    } catch (e) {
        if (!(e instanceof PresetError))
            throw e;
        toast(window, _('This file is not a Resource Monitor preset.'));
        return;
    }
    const confirm = new Adw.AlertDialog({
        heading: _('Import preset?'),
        body: _('The current settings are replaced by the ones in “%s”.').replace('%s', file.get_basename()),
    });
    confirm.add_response('cancel', _('Cancel'));
    confirm.add_response('import', _('Import'));
    confirm.set_response_appearance('import', Adw.ResponseAppearance.SUGGESTED);
    confirm.set_default_response('import');
    confirm.set_close_response('cancel');
    confirm.connect('response', (_d, response) => {
        if (response !== 'import')
            return;
        const {skipped} = importPreset(settings, data);
        toast(window, skipped.length
            ? _('Preset imported; %d invalid or unknown settings were ignored.').replace('%d', skipped.length)
            : _('Preset imported.'));
    });
    confirm.present(window);
}

export function buildPresetGroup({settings, window, metadata}) {
    const group = new Adw.PreferencesGroup({
        title: _('Preset'),
        description: _('Save the current settings (items in the top bar, sensors, units…) to a file and load them back later or on another computer.'),
    });
    const fail = e => {
        logError(e, 'resource-monitor: preset');
        toast(window, _('The file could not be read or written.'));
    };
    const exportRow = new Adw.ButtonRow({title: _('Export preset…'), start_icon_name: 'document-save-symbolic'});
    exportRow.connect('activated', () => doExport(settings, window, metadata?.['version-name'] ?? '').catch(fail));
    const importRow = new Adw.ButtonRow({title: _('Import preset…'), start_icon_name: 'document-open-symbolic'});
    importRow.connect('activated', () => doImport(settings, window).catch(fail));
    group.add(exportRow);
    group.add(importRow);
    return group;
}
