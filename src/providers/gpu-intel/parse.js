// Intel GPU usage approximation from RC6 / gt-idle residency (research.md R9).
/** busy % = 100 − Δidle_ms / Δt_ms × 100; null without a valid baseline. */
export function intelBusy(prevIdleMs, idleMs, prevMonoUs, monoUs) {
    if (prevIdleMs === null || prevIdleMs === undefined || idleMs === null)
        return null;
    const dtMs = (monoUs - prevMonoUs) / 1000;
    const di = idleMs - prevIdleMs;
    if (!(dtMs > 0) || di < 0)
        return null;
    return Math.min(100, Math.max(0, 100 - 100 * di / dtMs));
}
