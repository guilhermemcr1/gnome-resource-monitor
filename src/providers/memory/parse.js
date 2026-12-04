// Pure parser for /proc/meminfo (research.md R4).

/** @returns {Object<string, number>} values in bytes */
export function parseMeminfo(text) {
    const out = {};
    for (const line of (text ?? '').split('\n')) {
        const m = /^(\w+):\s+(\d+)(?:\s+kB)?/.exec(line);
        if (m)
            out[m[1]] = Number(m[2]) * (line.includes('kB') ? 1024 : 1);
    }
    return out;
}

const block = (total, used) => ({total, used, percent: total > 0 ? 100 * used / total : null});

/** used = MemTotal − MemAvailable; swap used = SwapTotal − SwapFree */
export function memoryUsage(m) {
    const ram = m.MemTotal > 0 && m.MemAvailable !== undefined
        ? block(m.MemTotal, m.MemTotal - m.MemAvailable) : null;
    const swap = m.SwapTotal > 0 && m.SwapFree !== undefined
        ? block(m.SwapTotal, m.SwapTotal - m.SwapFree) : null;
    return {ram, swap};
}
