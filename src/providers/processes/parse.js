// Pure helpers for the top-processes list (research.md R10).

/** /proc/<pid>/stat → {pid, name, ticks: utime+stime, rssPages} or null */
export function parsePidStat(text) {
    if (!text)
        return null;
    const open = text.indexOf('('), close = text.lastIndexOf(')');
    if (open < 0 || close < open)
        return null;
    const pid = parseInt(text.slice(0, open), 10);
    const rest = text.slice(close + 2).trim().split(/\s+/);
    // field n (1-based) is rest[n - 3]: utime 14, stime 15, rss 24
    const utime = Number(rest[11]), stime = Number(rest[12]), rss = Number(rest[21]);
    if (!Number.isFinite(pid) || !Number.isFinite(utime) || !Number.isFinite(stime) || !Number.isFinite(rss))
        return null;
    return {pid, name: text.slice(open + 1, close), ticks: utime + stime, rssPages: rss};
}

/** Page size from our own VmRSS (kB) vs resident pages, rounded to a power of two. */
export function pageSizeFrom(statusText, statmText) {
    const kb = Number(/VmRSS:\s+(\d+)\s+kB/.exec(statusText ?? '')?.[1]);
    const pages = Number((statmText ?? '').trim().split(/\s+/)[1]);
    if (!(kb > 0) || !(pages > 0))
        return 4096;
    const raw = kb * 1024 / pages;
    return 2 ** Math.round(Math.log2(raw));
}

/** CPU% of one process (100% = one full core). */
export function processCpuPercent(prevTicks, ticks, prevTotal, total, nCpu) {
    if (prevTicks === null || prevTicks === undefined || !(total > prevTotal))
        return null;
    const d = ticks - prevTicks;
    if (d < 0)
        return null;
    return 100 * d / (total - prevTotal) * nCpu;
}

export function topN(list, key, n) {
    return [...list].sort((a, b) => (b[key] ?? -1) - (a[key] ?? -1)).slice(0, n);
}
