// amdgpu sysfs value conversion (research.md R9).

/** Raw sysfs integers → canonical units (°C, W); other metrics are already canonical. */
export function convertAmd(metric, raw) {
    if (raw === null)
        return null;
    if (metric === 'temperature')
        return raw / 1000;
    if (metric === 'power')
        return raw / 1e6;
    return raw;
}
