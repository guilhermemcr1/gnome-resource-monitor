// Pure helpers for the `panel-items` setting (contracts/gsettings-schema.md;
// data-model.md PanelItem.*). Shared by the indicator and the preferences.
import GLib from 'gi://GLib';
import {isValidId, CPU_CORES_USAGE, netPairBase} from './ids.js';

export const FORMATS = ['text', 'bar', 'graph'];
export const CPU_TOTAL_USAGE = 'cpu/total/usage';
export const CPU_FREQUENCY = 'cpu/total/frequency';

const DEFAULTS = {format: 'text', showIcon: true, showLabel: false, max: 0, label: '', levelColor: true};

/** Unpacked `aa{sv}` (array of plain objects) → validated PanelItem[] (invalid dicts are dropped). */
export function unpackItems(raw) {
    if (!Array.isArray(raw))
        return [];
    const out = [];
    for (const d of raw) {
        if (!d || typeof d !== 'object' || !isValidId(d.id))
            continue;
        const format = d.format ?? DEFAULTS.format;
        if (!FORMATS.includes(format))
            continue;
        out.push({
            id: d.id,
            format,
            showIcon: typeof d['show-icon'] === 'boolean' ? d['show-icon'] : DEFAULTS.showIcon,
            showLabel: typeof d['show-label'] === 'boolean' ? d['show-label'] : DEFAULTS.showLabel,
            max: Number.isFinite(d.max) && d.max > 0 ? d.max : DEFAULTS.max,
            label: typeof d.label === 'string' ? d.label.trim() : DEFAULTS.label,
            levelColor: typeof d['level-color'] === 'boolean' ? d['level-color'] : DEFAULTS.levelColor,
        });
    }
    return out;
}

/** PanelItem[] → plain dicts (defaults omitted), ready for packItems(). */
export function toDicts(items) {
    return items.map(i => {
        const d = {id: i.id, format: i.format ?? 'text'};
        if (i.showIcon === false)
            d['show-icon'] = false;
        if (i.showLabel === true)
            d['show-label'] = true;
        if (i.max > 0)
            d.max = i.max;
        if (i.label?.trim())
            d.label = i.label.trim();
        if (i.levelColor === false)
            d['level-color'] = false;
        return d;
    });
}

export function packItems(items) {
    return new GLib.Variant('aa{sv}', toDicts(items).map(d => {
        const v = {};
        for (const [k, val] of Object.entries(d)) {
            const t = typeof val === 'boolean' ? 'b' : typeof val === 'number' ? 'd' : 's';
            v[k] = new GLib.Variant(t, val);
        }
        return v;
    }));
}

export function readItems(settings) {
    return unpackItems(settings.get_value('panel-items').recursiveUnpack());
}

export function writeItems(settings, items) {
    settings.set_value('panel-items', packItems(items));
}

/** Formats a reading supports. `bar` needs a known scale; `graph` takes any numeric reading. */
export function allowedFormats(descriptor, item = {}) {
    if (netPairBase(item.id))
        return ['text']; // two stacked values: no single scale for a bar/graph
    const numeric = descriptor && !['text', 'state'].includes(descriptor.kind);
    if (!numeric)
        return ['text'];
    const hasScale = (descriptor.scaleMax > 0) || (item.max > 0);
    return hasScale ? ['text', 'bar', 'graph'] : ['text', 'graph'];
}

export function isFormatAllowed(descriptor, item) {
    return allowedFormats(descriptor, item).includes(item.format);
}

export function move(items, from, to) {
    const out = [...items];
    if (from < 0 || from >= out.length || to < 0 || to >= out.length)
        return out;
    const [it] = out.splice(from, 1);
    out.splice(to, 0, it);
    return out;
}

export function removeAt(items, index) {
    return items.filter((_it, k) => k !== index);
}

export function hasPerCore(items) {
    return items.some(i => i.id === CPU_CORES_USAGE);
}

/** "Uso por núcleo" switch: swap the CPU usage item id (single source of truth). */
export function setPerCore(items, perCore) {
    const from = perCore ? CPU_TOTAL_USAGE : CPU_CORES_USAGE;
    const to = perCore ? CPU_CORES_USAGE : CPU_TOTAL_USAGE;
    if (items.some(i => i.id === from))
        return items.map(i => (i.id === from ? {...i, id: to} : i));
    if (perCore && !items.some(i => i.id === to))
        return [{id: to, format: 'bar', showIcon: true, showLabel: false, max: 0, label: ''}, ...items];
    return items;
}

/** Reading of a pinged address shown in the bar ('last', 'avg', 'loss'), or null. */
export function pingMetric(items, host) {
    return items.find(i => i.id.startsWith(`ping/${host}/`))?.id.split('/').at(-1) ?? null;
}

/** Show one reading of a pinged address in the bar, or none (metric null). */
export function setPingMetric(items, host, metric) {
    const prefix = `ping/${host}/`;
    const current = items.find(i => i.id.startsWith(prefix));
    if (metric === null)
        return items.filter(i => !i.id.startsWith(prefix));
    if (current)
        return items.map(i => (i === current ? {...i, id: prefix + metric} : i));
    return [...items, {...DEFAULTS, id: prefix + metric}];
}

export function hasFrequency(items) {
    return items.some(i => i.id === CPU_FREQUENCY);
}

/** Add the average CPU frequency right after the CPU usage item (or first), or remove it. */
export function setFrequency(items, on) {
    if (!on)
        return items.filter(i => i.id !== CPU_FREQUENCY);
    if (hasFrequency(items))
        return items;
    const item = {id: CPU_FREQUENCY, format: 'text', showIcon: false, showLabel: false, max: 0, label: ''};
    const k = items.findIndex(i => i.id === CPU_TOTAL_USAGE || i.id === CPU_CORES_USAGE);
    return [...items.slice(0, k + 1), item, ...items.slice(k + 1)];
}
