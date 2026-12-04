// Pure parsers for CPU data (/proc/stat, cpufreq, /proc/loadavg, /proc/cpuinfo).

/** @returns {{total:number[]|null, cores:{index:number, fields:number[]}[]}} */
export function parseProcStat(text) {
    const out = {total: null, cores: []};
    if (!text)
        return out;
    for (const line of text.split('\n')) {
        const m = /^cpu(\d*)\s+(.+)$/.exec(line);
        if (!m)
            continue;
        const fields = m[2].trim().split(/\s+/).map(Number);
        if (fields.length < 4 || fields.some(n => !Number.isFinite(n)))
            continue;
        if (m[1] === '')
            out.total = fields;
        else
            out.cores.push({index: Number(m[1]), fields});
    }
    out.cores.sort((a, b) => a.index - b.index);
    return out;
}

/** idle = idle + iowait; total = user..steal (guest is already counted in user/nice). */
export function cpuTimes(fields) {
    const f = [...fields.slice(0, 8)];
    while (f.length < 8)
        f.push(0);
    const idle = f[3] + f[4];
    const total = f.reduce((a, b) => a + b, 0);
    return {idle, total};
}

/** Busy % between two samples; null on first sample or counter decrease. */
export function usagePercent(prev, cur) {
    if (!prev || !cur)
        return null;
    const dt = cur.total - prev.total;
    const di = cur.idle - prev.idle;
    if (dt <= 0 || di < 0 || di > dt)
        return null;
    return Math.min(100, Math.max(0, 100 * (dt - di) / dt));
}

/** scaling_cur_freq is in kHz → Hz */
export function parseFreqKHz(text) {
    const n = parseInt(text ?? '', 10);
    return Number.isFinite(n) && n > 0 ? n * 1000 : null;
}

/** @returns {[number,number,number]|null} */
export function parseLoadavg(text) {
    const parts = (text ?? '').trim().split(/\s+/).slice(0, 3).map(Number);
    return parts.length === 3 && parts.every(Number.isFinite) ? parts : null;
}

export function parseCpuModel(text) {
    const m = /^model name\s*:\s*(.+)$/m.exec(text ?? '');
    return m ? m[1].replace(/\s+/g, ' ').trim() : null;
}
