// Pure helpers for hwmon sysfs attributes (research.md R7).
// One row per sensor type: adding a type here is all a new sensor kind needs.
import {_, N_} from '../../core/i18n.js';

/** type → reading descriptor + raw-value conversion */
export const SENSOR_TYPES = {
    temp: {kind: 'temperature', unit: '°C', metric: 'temperature', convert: raw => raw / 1000},
    fan: {kind: 'fan_speed', unit: 'RPM', metric: 'rpm', convert: raw => raw},
    // pwmN 0–255 → duty %; pairing with fanN of the same index is visual only
    pwm: {kind: 'fan_duty', unit: '%', metric: 'duty', convert: raw => Math.round(raw * 100 / 255)},
    in: {kind: 'voltage', unit: 'V', metric: 'voltage', convert: raw => raw / 1000},
    curr: {kind: 'current', unit: 'A', metric: 'current', convert: raw => raw / 1000},
    power: {kind: 'power', unit: 'W', metric: 'power', convert: raw => raw / 1e6},
};

const RANK = {temp: 0, fan: 1, pwm: 1, in: 2, curr: 3, power: 4};

const ATTR_RE = /^(temp|fan|pwm|in|curr|power)(\d+)(?:_([a-z_]+))?$/;

export function parseAttrName(name) {
    const m = ATTR_RE.exec(name);
    if (!m)
        return null;
    return {type: m[1], index: Number(m[2]), suffix: m[3] ?? ''};
}

/** Value file suffix for a type ('' for bare pwmN). */
export function valueSuffixes(type) {
    if (type === 'pwm')
        return [''];
    if (type === 'power')
        return ['input', 'average'];
    return ['input'];
}

/**
 * Group attribute files into sensors that have a readable value file.
 * @param {string[]} names
 * @returns {{key:string, type:string, index:number, suffixes:Set<string>, valueSuffix:string}[]}
 */
export function groupSensors(names, types = Object.keys(SENSOR_TYPES)) {
    const map = new Map();
    for (const n of names) {
        const a = parseAttrName(n);
        if (!a || !types.includes(a.type))
            continue;
        const key = `${a.type}${a.index}`;
        if (!map.has(key))
            map.set(key, {key, type: a.type, index: a.index, suffixes: new Set()});
        map.get(key).suffixes.add(a.suffix);
    }
    const out = [];
    for (const s of map.values()) {
        const v = valueSuffixes(s.type).find(x => s.suffixes.has(x));
        if (v !== undefined)
            out.push({...s, valueSuffix: v});
    }
    // fanN and pwmN of the same index end up next to each other
    return out.sort((a, b) => RANK[a.type] - RANK[b.type] || a.index - b.index ||
        (a.type === 'fan' ? -1 : 1));
}

export function defaultLabel(type, index) {
    if (type === 'fan')
        return _('Fan %d').replace('%d', index);
    if (type === 'pwm')
        return _('Fan %d duty').replace('%d', index);
    return `${type}${index}`;
}

export function attrFile(sensor, suffix = sensor.valueSuffix) {
    return suffix ? `${sensor.key}_${suffix}` : sensor.key;
}

export function convert(type, text) {
    const raw = parseInt(String(text ?? '').trim(), 10);
    if (!Number.isFinite(raw))
        return null;
    const t = SENSOR_TYPES[type];
    return t ? t.convert(raw) : raw;
}

const CHIPS = {
    coretemp: 'CPU (coretemp)',
    k10temp: 'CPU (k10temp)',
    zenpower: 'CPU (zenpower)',
    cpu_thermal: 'CPU',
    nvme: 'NVMe SSD',
    drivetemp: N_('Disk (drivetemp)'),
    amdgpu: 'AMD GPU',
    nouveau: 'NVIDIA GPU (nouveau)',
    i915: 'Intel GPU',
    xe: 'Intel GPU (xe)',
    acpitz: N_('ACPI thermal zone'),
    pch_cannonlake: N_('Chipset (PCH)'),
    iwlwifi_1: 'Wi-Fi',
};

export function chipLabel(name) {
    if (CHIPS[name])
        return _(CHIPS[name]);
    if (/^pch_/.test(name))
        return _('Chipset (PCH)');
    if (/^iwlwifi/.test(name))
        return 'Wi-Fi';
    if (/^nct\d+|^it\d+/.test(name))
        return _('Motherboard (%s)').replace('%s', name);
    return name;
}
