// Level of a reading (normal / medium / high) and the colors that go with it.
// Pure: limits and colors come from the settings through readLevelPrefs().

/** Groups with their own pair of limits (settings `<group>-medium` and `<group>-high`). */
export const LEVEL_GROUPS = ['cpu', 'memory', 'gpu', 'temperature', 'disk', 'ping'];
export const LEVELS = ['normal', 'medium', 'high'];

/**
 * Default graph color of each kind of data in the menu (setting `graph-colors` overrides).
 * Pairs drawn together (RAM and swap, in and out) were checked for color blindness; yellow and
 * red are left to the levels.
 */
export const DEFAULT_GRAPH_COLORS = {
    cpu: '#4a90e8',
    memory: '#8f83ea',
    swap: '#d86ba6',
    gpu: '#8f83ea',
    temperature: '#1fa37c',
    download: '#4a90e8',
    upload: '#d86ba6',
    read: '#4a90e8',
    write: '#d86ba6',
    disk: '#4a90e8',
    battery: '#1fa37c',
    ping: '#1fa37c',
};

/** White, the default of the normal level, stands for the theme's own text color. */
export const PLAIN_COLOR = '#ffffff';

const HEX = /^#[0-9a-f]{6}$/i;

export const validColor = text => typeof text === 'string' && HEX.test(text);

/** '#rrggbb' → [r, g, b] in 0–1; invalid text becomes white. */
export function parseColor(text) {
    if (!validColor(text))
        return [1, 1, 1];
    return [1, 3, 5].map(i => parseInt(text.slice(i, i + 2), 16) / 255);
}

/** Group whose limits apply to a reading (or descriptor), or null when it has no level. */
export function levelGroup(reading) {
    if (!reading)
        return null;
    if (reading.kind === 'temperature')
        return 'temperature';
    if (reading.kind === 'latency')
        return 'ping';
    if (reading.unit !== '%')
        return null;
    const id = reading.id ?? '';
    if (id.startsWith('cpu/'))
        return 'cpu';
    if (id.startsWith('memory/'))
        return 'memory';
    if (id.startsWith('gpu/') && id.endsWith('/usage'))
        return 'gpu';
    if (id.startsWith('fs/'))
        return 'disk';
    return null;
}

/**
 * @param {object|null} reading
 * @param {Object<string, {medium: number, high: number}>} limits
 * @returns {'normal'|'medium'|'high'|null} null when the reading has no level right now
 */
export function levelOf(reading, limits) {
    const limit = limits?.[levelGroup(reading)];
    if (!limit || reading.available === false)
        return null;
    if (reading.failed)
        return 'high'; // e.g. the ping target stopped answering
    if (!Number.isFinite(reading.value))
        return null;
    if (reading.value >= limit.high)
        return 'high';
    return reading.value >= limit.medium ? 'medium' : 'normal';
}

/** A level's color; text that is not a color (e.g. from an edited preset) gives the default. */
export function levelColor(settings, level) {
    const color = settings.get_string(`color-${level}`);
    return validColor(color) ? color : settings.get_default_value(`color-${level}`).deepUnpack();
}

/** Settings → {levelColors, limits, colors, graphColors}. */
export function readLevelPrefs(settings) {
    const custom = settings.get_value('graph-colors').deepUnpack();
    const graphColors = {...DEFAULT_GRAPH_COLORS};
    for (const key of Object.keys(graphColors)) {
        if (validColor(custom[key]))
            graphColors[key] = custom[key];
    }
    return {
        levelColors: settings.get_boolean('level-colors'),
        limits: Object.fromEntries(LEVEL_GROUPS.map(g =>
            [g, {medium: settings.get_int(`${g}-medium`), high: settings.get_int(`${g}-high`)}])),
        colors: Object.fromEntries(LEVELS.map(l => [l, levelColor(settings, l)])),
        graphColors,
    };
}

/** Color of a value's text in the menu: only a medium or high level stands out. */
export function levelInk(reading, prefs) {
    const level = prefs.levelColors ? levelOf(reading, prefs.limits) : null;
    return level === 'medium' || level === 'high' ? prefs.colors[level] : null;
}

/** Color of a reading in the menu: its own color, or the medium/high one when it gets there. */
export function graphColor(reading, key, prefs) {
    return levelInk(reading, prefs) ?? prefs.graphColors[key];
}
