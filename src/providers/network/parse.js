// Pure parser for /proc/net/dev (research.md R5).

/** @returns {{iface:string, rx:number, tx:number}[]} */
export function parseNetDev(text) {
    const out = [];
    for (const line of (text ?? '').split('\n')) {
        const m = /^\s*([^\s:]+):\s*(.+)$/.exec(line);
        if (!m)
            continue;
        const f = m[2].trim().split(/\s+/).map(Number);
        if (f.length < 9 || !Number.isFinite(f[0]) || !Number.isFinite(f[8]))
            continue;
        out.push({iface: m[1], rx: f[0], tx: f[8]});
    }
    return out;
}

/** bytes/s from two counters and a monotonic delta in µs; null on reset or no baseline. */
export function rate(prev, cur, dtUs) {
    if (prev === null || prev === undefined || cur === null || cur === undefined || !(dtUs > 0))
        return null;
    const d = cur - prev;
    return d < 0 ? null : d / (dtUs / 1e6);
}
