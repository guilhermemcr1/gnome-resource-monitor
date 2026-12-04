// Groups per-core CPU readings (cpu/coreN/usage, cpu/coreN/frequency) into one entry per
// core, so the details menu can show them as a table: core · usage · frequency.
const CORE_RE = /^cpu\/core(\d+)\/(usage|frequency)$/;

/**
 * @param {{id: string}[]} readings descriptors of one source, in display order
 * @returns {{cores: {index: number, usage: object|null, frequency: object|null}[], rest: object[]}}
 */
export function splitPerCore(readings) {
    const byCore = new Map();
    const rest = [];
    for (const d of readings) {
        const m = CORE_RE.exec(d.id);
        if (!m) {
            rest.push(d);
            continue;
        }
        const index = Number(m[1]);
        if (!byCore.has(index))
            byCore.set(index, {index, usage: null, frequency: null});
        byCore.get(index)[m[2]] = d;
    }
    const cores = [...byCore.values()].sort((a, b) => a.index - b.index);
    return {cores, rest};
}
