// Pure helpers for the ping monitor: host check, `ping -O` output and the sample window.

/** Host name or IP address that is safe to hand to `ping` (never an option or a path). */
export function validHost(text) {
    return typeof text === 'string' && text.length <= 253 &&
        /^[\p{L}\p{N}_:][\p{L}\p{N}._:%-]*$/u.test(text);
}

/** One line of `ping -n -O` → {seq, ms} (ms null when the probe was lost), or null. */
export function parsePingLine(line) {
    const seq = /\b(?:icmp_)?seq=(\d+)/.exec(line);
    if (!seq)
        return null;
    const time = /\btime[=<]([\d.]+)\s*ms/.exec(line);
    if (time)
        return {seq: Number(seq[1]), ms: Number(time[1])};
    if (/no answer yet|unreachable|exceeded|prohibited|filtered/i.test(line))
        return {seq: Number(seq[1]), ms: null};
    return null;
}

/** Probes of one target inside the averaging window. */
export class PingWindow {
    constructor() {
        this._samples = []; // {key, ms, at}, oldest first
        this._run = 0;
        this.added = 0; // probes ever added: tells a new probe from the same one read again
    }

    /** A new `ping` process numbers its probes from 1 again. */
    restart() {
        this._run++;
    }

    add({seq, ms}, at) {
        const key = `${this._run}:${seq}`;
        const known = this._samples.findLast(s => s.key === key);
        if (known) {
            known.ms ??= ms; // late answer to a probe already counted as lost
            return;
        }
        this._samples.push({key, ms, at});
        this.added++;
    }

    /** @returns {{last: number|null, avg: number|null, loss: number|null}} */
    stats(now, windowUs) {
        // the latest probe always counts, even with a window shorter than the interval
        const first = this._samples.findIndex(s => now - s.at <= windowUs);
        this._samples.splice(0, first < 0 ? this._samples.length - 1 : first);
        const count = this._samples.length;
        if (!count)
            return {last: null, avg: null, loss: null};
        const answered = this._samples.filter(s => s.ms !== null);
        return {
            last: this._samples[count - 1].ms,
            avg: answered.length ? answered.reduce((sum, s) => sum + s.ms, 0) / answered.length : null,
            loss: 100 * (count - answered.length) / count,
        };
    }

    clear() {
        this._samples = [];
    }
}
