// Pure value formatting (data-model.md Reading.kind / Reading.unit / Reading.value).
import {_, decimalSeparator} from './i18n.js';

export const DASH = '—';

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
const BIT_UNITS = ['b', 'kb', 'Mb', 'Gb', 'Tb'];

function scaled(value, base, units, decimals, suffix = '') {
    let v = Math.abs(value), i = 0;
    while (v >= base && i < units.length - 1) {
        v /= base;
        i++;
    }
    const sign = value < 0 ? '-' : '';
    const text = i === 0 ? String(Math.round(v)) : localized(v.toFixed(decimals));
    return `${sign}${text} ${units[i]}${suffix}`;
}

export function formatBytes(bytes, decimals = 1) {
    return scaled(bytes, 1024, BYTE_UNITS, decimals);
}

export function formatRate(bytesPerSec, prefs) {
    const d = prefs.decimals ?? 1;
    if (prefs.networkUnit === 'bits')
        return scaled(bytesPerSec * 8, 1000, BIT_UNITS, d, '/s');
    return scaled(bytesPerSec, 1024, BYTE_UNITS, d, '/s');
}

function localized(text) {
    const sep = decimalSeparator();
    return sep === '.' ? text : text.replace('.', sep);
}

/** Number with `d` decimals in the interface language ("1,5" / "1.5"). */
export function formatNumber(v, d) {
    return localized(Number(v).toFixed(d));
}

function fixed(v, d) {
    return localized(Number(v).toFixed(d));
}

const STATES = {
    Charging: () => _('Charging'),
    Discharging: () => _('Discharging'),
    Full: () => _('Full'),
    'Not charging': () => _('Not charging'),
    Unknown: () => _('Unknown'),
    sleeping: () => _('sleeping'),
    online: () => _('connected'),
    offline: () => _('disconnected'),
};

export function formatState(value) {
    return STATES[value]?.() ?? String(value);
}

/**
 * @param {object|null} reading
 * @param {{temperatureUnit?:string, networkUnit?:string, decimals?:number}} prefs
 */
export function formatReading(reading, prefs = {}) {
    if (!reading || reading.available === false || reading.value === null || reading.value === undefined)
        return DASH;
    const d = prefs.decimals ?? 1;
    const v = reading.value;

    switch (reading.kind) {
    case 'fan_speed':
        return v === 0 ? _('stopped') : `${Math.round(v)} RPM`;
    case 'fan_duty':
        return reading.max ? `${fixed(v, d)}% (${_('max')})` : `${fixed(v, d)}%`;
    case 'fan_level':
        return _('level %d of %d').replace('%d', v).replace('%d', reading.scaleMax ?? '?');
    case 'duration': {
        const m = Math.floor(v / 60);
        return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    }
    case 'load':
        return fixed(v, 2);
    case 'count':
        return String(Math.round(v));
    case 'state':
        return formatState(v);
    case 'text':
        return String(v);
    }

    switch (reading.unit) {
    case '%':
        return `${fixed(v, d)}%`;
    case '°C':
        return prefs.temperatureUnit === 'fahrenheit'
            ? `${fixed(v * 9 / 5 + 32, d)}°F`
            : `${fixed(v, d)}°C`;
    case 'B/s':
        return formatRate(v, prefs);
    case 'B':
        return formatBytes(v, d);
    case 'Hz':
        return v >= 1e9 ? `${fixed(v / 1e9, 2)} GHz` : `${Math.round(v / 1e6)} MHz`;
    case 'RPM':
        return `${Math.round(v)} RPM`;
    case 'V':
    case 'A':
    case 'W':
        return `${fixed(v, d)} ${reading.unit}`;
    case 's':
        return `${Math.round(v)} s`;
    default:
        return typeof v === 'number' ? fixed(v, d) : String(v);
    }
}

/** Widest plausible text for a reading, used as label min-width (FR-029). */
export function worstCaseText(reading, prefs = {}) {
    const samples = {
        '%': 100,
        '°C': 100,
        'B/s': 999.9 * 1024 * 1024,
        'B': 999.9 * 1024 ** 3,
        'Hz': 9.99e9,
        'RPM': 9999,
        'V': 99.99,
        'A': 99.99,
        'W': 999.9,
    };
    if (reading.kind === 'fan_speed')
        return '9999 RPM';
    const value = samples[reading.unit] ?? 999.9;
    const text = formatReading({...reading, value, available: true}, prefs);
    return reading.unit === '°C' && prefs.temperatureUnit === 'fahrenheit'
        ? formatReading({...reading, value: 150, available: true}, prefs)
        : text;
}
