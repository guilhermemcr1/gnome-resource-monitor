// Preset export/import: the extension's settings as a small JSON file.
// Values are stored in GVariant text format (e.g. "[{'id': <'cpu/total/usage'>}]") so every
// type round-trips exactly; on import each value is parsed with the schema's own type and
// range-checked, unknown or invalid keys are skipped, and the rest is applied at once.
import GLib from 'gi://GLib';

export const PRESET_FORMAT = 'gnome-resource-monitor-preset';
export const PRESET_VERSION = 1;

/** Not part of a monitoring layout: a personal choice and the internal migration marker. */
const EXCLUDED = new Set(['language', 'schema-version']);

export class PresetError extends Error {}

/**
 * @param {Gio.Settings} settings
 * @param {{extensionVersion?: string}} [info]
 * @returns {{format: string, version: number, extensionVersion: string, settings: Object<string, string>}}
 */
export function exportPreset(settings, {extensionVersion = ''} = {}) {
    const values = {};
    for (const key of settings.settings_schema.list_keys().sort()) {
        if (!EXCLUDED.has(key))
            values[key] = settings.get_value(key).print(true);
    }
    return {format: PRESET_FORMAT, version: PRESET_VERSION, extensionVersion, settings: values};
}

/** Parse the text of a preset file; throws PresetError when it is not one. */
export function parsePreset(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new PresetError('not JSON');
    }
    if (data?.format !== PRESET_FORMAT || typeof data.settings !== 'object' || data.settings === null)
        throw new PresetError('not a preset');
    if (!Number.isInteger(data.version) || data.version > PRESET_VERSION)
        throw new PresetError('newer preset version');
    return data;
}

/**
 * Apply a parsed preset. Keys missing from the file keep their current value.
 * @returns {{applied: string[], skipped: string[]}}
 */
export function importPreset(settings, data) {
    const schema = settings.settings_schema;
    const known = new Set(schema.list_keys());
    const valid = [], skipped = [];
    for (const [key, text] of Object.entries(data.settings)) {
        if (!known.has(key) || EXCLUDED.has(key) || typeof text !== 'string') {
            skipped.push(key);
            continue;
        }
        const schemaKey = schema.get_key(key);
        let value;
        try {
            value = GLib.Variant.parse(schemaKey.get_value_type(), text, null, null);
        } catch {
            skipped.push(key);
            continue;
        }
        if (!schemaKey.range_check(value)) {
            skipped.push(key);
            continue;
        }
        valid.push([key, value]);
    }
    // One change notification batch: the extension rebuilds once, not per key.
    settings.delay();
    try {
        for (const [key, value] of valid)
            settings.set_value(key, value);
    } finally {
        settings.apply();
    }
    return {applied: valid.map(([key]) => key), skipped};
}
