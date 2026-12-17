import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {readLevelPrefs, DEFAULT_GRAPH_COLORS} from '../../src/core/levels.js';
import {exportPreset, parsePreset, importPreset, PresetError} from '../../src/core/preset.js';

const REPO = GLib.path_get_dirname(GLib.path_get_dirname(FIXTURES));
const SCHEMA_ID = 'org.gnome.shell.extensions.gnome-resource-monitor';

function freshSettings() {
    const dir = GLib.dir_make_tmp('rm-schema-XXXXXX');
    GLib.spawn_command_line_sync(`glib-compile-schemas --targetdir=${dir} ${REPO}/schemas`);
    const source = Gio.SettingsSchemaSource.new_from_directory(dir, null, false);
    const schema = source.lookup(SCHEMA_ID, false);
    return new Gio.Settings({settings_schema: schema, backend: Gio.memory_settings_backend_new()});
}

describe('preset export/import', () => {
    it('round-trips every setting (except the interface language) through JSON', () => {
        const a = freshSettings();
        a.set_double('update-interval', 5);
        a.set_string('temperature-unit', 'fahrenheit');
        a.set_double('panel-scale', 0.8);
        a.set_string('language', 'en');
        a.set_value('panel-items', new GLib.Variant('aa{sv}', [
            {id: new GLib.Variant('s', 'cpu/total/frequency'), label: new GLib.Variant('s', 'Freq')},
        ]));
        a.set_value('sensor-aliases', new GLib.Variant('a{ss}', {'hwmon/x/temp1/temperature': 'SSD'}));

        const text = JSON.stringify(exportPreset(a, {extensionVersion: '0.1.0'}), null, 2);
        const data = parsePreset(text);
        expect(data.extensionVersion).toBe('0.1.0');
        expect(Object.keys(data.settings)).not.toContain('language');

        const b = freshSettings();
        const result = importPreset(b, data);
        expect(result.skipped).toEqual([]);
        for (const key of a.settings_schema.list_keys().filter(k => !['language', 'schema-version'].includes(k)))
            expect(b.get_value(key).equal(a.get_value(key))).toBe(true);
        expect(b.get_string('language')).toBe(''); // personal choice is not imported
    });

    it('skips unknown, mistyped and out-of-range values and keeps the rest', () => {
        const s = freshSettings();
        const result = importPreset(s, parsePreset(JSON.stringify({
            format: 'gnome-resource-monitor-preset', version: 1,
            settings: {
                'update-interval': '3.0',
                'decimal-places': '9', // range 0–2
                'temperature-unit': "'kelvin'", // not a choice
                'show-processes': "'yes'", // wrong type
                'no-such-key': 'true',
                'panel-scale': '0.7',
            },
        })));
        expect(result.applied.sort()).toEqual(['panel-scale', 'update-interval']);
        expect(result.skipped.length).toBe(4);
        expect(s.get_double('update-interval')).toBe(3);
        expect(s.get_int('decimal-places')).toBe(1);
        expect(s.get_string('temperature-unit')).toBe('celsius');
    });

    it('rejects files that are not presets', () => {
        const bad = ['not json', '{"format":"other","version":1,"settings":{}}',
            '{"format":"gnome-resource-monitor-preset","version":99,"settings":{}}'];
        for (const text of bad) {
            let err = null;
            try {
                parsePreset(text);
            } catch (e) {
                err = e;
            }
            expect(err instanceof PresetError).toBe(true);
        }
    });
});

describe('level settings', () => {
    it('text that is not a color falls back to the default', () => {
        const s = freshSettings();
        s.set_string('color-high', 'red; font-size: 90px');
        s.set_string('color-normal', '#112233');
        s.set_value('graph-colors', new GLib.Variant('a{ss}', {cpu: '#445566', memory: 'x', other: '#000000'}));
        const prefs = readLevelPrefs(s);
        expect([prefs.colors.high, prefs.colors.normal]).toEqual(['#ff7b63', '#112233']);
        expect(prefs.graphColors).toEqual({...DEFAULT_GRAPH_COLORS, cpu: '#445566'});
        expect(prefs.limits.ping).toEqual({medium: 80, high: 200});
    });
});
