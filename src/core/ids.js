// Reading/Source ID helpers. Contract: specs/001-hardware-monitor-panel/contracts/metric-ids.md
// Changing these formats is an incompatible settings change (constitution IV).

export const CPU_CORES_USAGE = 'cpu/cores/usage';
export const CPU_TEMP = 'sensor/cpu-temp';
export const GPU_PRIMARY_PREFIX = 'gpu/primary/';
const NET_PAIR = /^(net\/[^/]+)\/rxtx$/;

/** `net/<iface>/rxtx` (compact upload + download) → `net/<iface>`, else null. */
export function netPairBase(id) {
    return NET_PAIR.exec(id ?? '')?.[1] ?? null;
}

/** Concrete IDs of a compact network pair, upload first (shown on top). */
export function netPairIds(id) {
    const base = netPairBase(id);
    return base ? [`${base}/tx`, `${base}/rx`] : [];
}

export function escapeSegment(s) {
    return String(s).replaceAll('/', '_').replace(/\s+/g, '_');
}

export function readingId(...segments) {
    return segments.join('/');
}

/** '/' → '_', '/home' → '_home' */
export function mountSegment(mountpoint) {
    return escapeSegment(mountpoint);
}

export function hwmonSourceId(name, deviceBasename) {
    return `hwmon/${escapeSegment(name)}-${escapeSegment(deviceBasename || 'virtual')}`;
}

export function isValidId(id) {
    if (typeof id !== 'string' || !id)
        return false;
    const parts = id.split('/');
    return parts.length >= 2 && parts.every(p => p.length > 0 && !/\s/.test(p));
}

export function isAggregate(id) {
    return id === CPU_CORES_USAGE || id === CPU_TEMP || id.startsWith(GPU_PRIMARY_PREFIX) || netPairBase(id) !== null;
}

export function gpuPrimaryMetric(id) {
    return id.startsWith(GPU_PRIMARY_PREFIX) ? id.slice(GPU_PRIMARY_PREFIX.length) : null;
}

export function lastSegment(id) {
    return id.slice(id.lastIndexOf('/') + 1);
}
