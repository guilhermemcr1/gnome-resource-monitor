// nvidia-smi CSV parsing (research.md R9).
export const SMI_QUERY = 'pci.bus_id,utilization.gpu,memory.used,memory.total,temperature.gpu,clocks.gr,power.draw,fan.speed,name';

export function normalizePci(busId) {
    const m = /([0-9a-f]{4}:[0-9a-f]{2}:[0-9a-f]{2}\.[0-9a-f])$/i.exec((busId ?? '').trim());
    return m ? m[1].toLowerCase() : null;
}

const smiNum = s => {
    const t = (s ?? '').trim();
    if (!t || t.startsWith('['))
        return null; // [N/A], [Not Supported]
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
};

/** One `--format=csv,noheader,nounits` line → values in canonical units. */
export function parseSmiLine(line) {
    const f = (line ?? '').split(',');
    if (f.length < 9)
        return null;
    const pci = normalizePci(f[0]);
    if (!pci)
        return null;
    const mib = v => (v === null ? null : v * 1048576);
    const usage = smiNum(f[1]), clk = smiNum(f[5]);
    return {
        pci,
        usage,
        vram_used: mib(smiNum(f[2])),
        vram_total: mib(smiNum(f[3])),
        temperature: smiNum(f[4]),
        frequency: clk === null ? null : clk * 1e6,
        power: smiNum(f[6]),
        fan: smiNum(f[7]),
        name: f.slice(8).join(',').trim(),
    };
}
