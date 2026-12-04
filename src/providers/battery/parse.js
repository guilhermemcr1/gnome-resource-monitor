// Pure battery math for /sys/class/power_supply (research.md R8).
// Supports energy_* (µWh) + power_now (µW) and charge_* (µAh) + current_now (µA) × voltage_now (µV).

const num = v => {
    const n = parseInt(v ?? '', 10);
    return Number.isFinite(n) ? n : null;
};

/** @param {Object<string,string|null>} f raw sysfs attribute texts */
export function parseBattery(f) {
    const voltageUv = num(f.voltage_now);
    const energy = num(f.energy_now) !== null;
    const now = energy ? num(f.energy_now) : num(f.charge_now);
    const full = energy ? num(f.energy_full) : num(f.charge_full);
    const design = energy ? num(f.energy_full_design) : num(f.charge_full_design);
    // rate in the same unit as `now`, per hour
    let rate = energy ? num(f.power_now) : num(f.current_now);
    if (rate !== null)
        rate = Math.abs(rate);
    let power = null;
    if (energy && rate !== null)
        power = rate / 1e6;
    else if (!energy && rate !== null && voltageUv !== null)
        power = rate * voltageUv / 1e12;

    const state = (f.status ?? '').trim() || 'Unknown';
    let time = null;
    if (rate > 0 && now !== null) {
        if (state === 'Discharging')
            time = now / rate * 3600;
        else if (state === 'Charging' && full !== null)
            time = Math.max(0, full - now) / rate * 3600;
    }
    let percent = num(f.capacity);
    if (percent === null && now !== null && full > 0)
        percent = 100 * now / full;
    const cycles = num(f.cycle_count);
    return {
        percent,
        state,
        power,
        voltage: voltageUv !== null ? voltageUv / 1e6 : null,
        health: full > 0 && design > 0 ? 100 * full / design : null,
        cycles: cycles > 0 ? cycles : null,
        time,
    };
}

/** 5-sample moving average (nulls skipped) so the remaining time does not jump around. */
export function smooth(buffer, value, size = 5) {
    if (value !== null && value !== undefined) {
        buffer.push(value);
        if (buffer.length > size)
            buffer.splice(0, buffer.length - size);
    }
    return buffer.length ? buffer.reduce((a, b) => a + b, 0) / buffer.length : null;
}
