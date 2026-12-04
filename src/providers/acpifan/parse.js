// Pure parser for ACPI fans exposed as thermal cooling devices (research.md R7 fallback).

/** @returns {{level:number, max:number, rpm:number|null}|null} */
export function parseAcpiFan({type, cur, max, rpm = null}) {
    if ((type ?? '').trim() !== 'Fan')
        return null;
    const level = parseInt(cur ?? '', 10), top = parseInt(max ?? '', 10);
    if (!Number.isFinite(level) || !Number.isFinite(top))
        return null;
    const r = parseInt(rpm ?? '', 10);
    return {level, max: top, rpm: Number.isFinite(r) ? r : null};
}
