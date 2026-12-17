// Ping monitor: one `ping` process per address chosen by the user, and only for those.
// This is the only part of the extension that sends anything to the network.
import GLib from 'gi://GLib';
import {_} from '../../core/i18n.js';
import {LineProcess} from '../../core/subprocess.js';
import {parsePingLine, PingWindow, validHost} from './parse.js';

const RETRY_US = 15_000_000; // a process that ended (e.g. unknown host) is started again after this
const SILENCE = 3; // intervals without any output before the target counts as not answering

export class PingProvider {
    constructor({findProgram = name => GLib.find_program_in_path(name), clock = () => GLib.get_monotonic_time()}) {
        this._findProgram = findProgram;
        this._clock = clock;
        this._program = null;
        this._targets = new Map(); // host → {name, proc, window, startedAt, heardAt, answeredAt, failed}
        this._interval = 5;
        this._windowUs = 60_000_000;
    }

    get category() {
        return 'ping';
    }

    /** The sources are a list kept by the user: one that is missing was removed on purpose. */
    get userDefined() {
        return true;
    }

    /** @param {{targets: {host: string, name: string}[], interval: number, window: number}} config seconds */
    configurePing({targets, interval, window}) {
        const restart = interval !== this._interval;
        this._interval = interval;
        this._windowUs = window * 1e6;
        const next = new Map();
        for (const {host, name} of targets) {
            if (!validHost(host) || next.has(host))
                continue;
            const target = this._targets.get(host) ?? this._createTarget();
            target.name = name || host;
            if (restart)
                this._stop(target);
            next.set(host, target);
        }
        for (const [host, target] of this._targets) {
            if (!next.has(host))
                target.proc.destroy();
        }
        this._targets = next;
    }

    _createTarget() {
        const target = {name: '', window: new PingWindow(), startedAt: null, heardAt: null, answeredAt: null, failed: false, proc: null};
        target.proc = new LineProcess({
            onLine: line => {
                const sample = parsePingLine(line);
                if (!sample)
                    return;
                target.heardAt = this._clock();
                if (sample.ms !== null) {
                    target.failed = false;
                    target.answeredAt = target.heardAt;
                }
                target.window.add(sample, target.heardAt);
            },
        });
        return target;
    }

    _start(host, target, now) {
        target.startedAt = now;
        target.heardAt = null;
        target.window.restart();
        // env keeps the output in English whatever the system language is
        target.proc.start(['env', 'LC_ALL=C', this._program, '-n', '-O', '-i', String(this._interval), '--', host]);
    }

    _stop(target) {
        target.proc.stop();
        target.startedAt = null;
        target.failed = false;
    }

    async discover() {
        this._program = this._findProgram('ping');
        const missing = this._program ? {}
            : {state: 'unsupported', stateReason: _('the “ping” program was not found')};
        return [...this._targets].map(([host, target]) => ({
            id: `ping/${host}`, category: 'ping', label: target.name, meta: {host}, ...missing,
            readings: [
                {id: `ping/${host}/last`, label: _('Last ping'), rawLabel: 'last', kind: 'latency', unit: 'ms', pinnable: true},
                {id: `ping/${host}/avg`, label: _('Average ping'), rawLabel: 'avg', kind: 'latency', unit: 'ms', pinnable: true},
                {id: `ping/${host}/loss`, label: _('Packet loss'), rawLabel: 'loss', kind: 'percent', unit: '%', scaleMax: 100, pinnable: true},
            ],
        }));
    }

    async update(wanted, _now) {
        const now = this._clock();
        const hosts = new Set([...wanted].map(id => id.split('/')[1]));
        const stats = new Map();
        for (const [host, target] of this._targets) {
            if (!hosts.has(host) || !this._program) {
                this._stop(target);
                continue;
            }
            stats.set(host, this._measure(host, target, now));
        }
        const out = [];
        for (const id of wanted) {
            const [, host, metric] = id.split('/');
            const s = stats.get(host);
            if (!s)
                continue;
            const reading = {id, sourceId: `ping/${host}`, value: s[metric], available: true,
                failed: metric !== 'loss' && s[metric] === null && s.failed};
            if (metric === 'last')
                reading.sequence = s.sequence; // the graph gets one bar per probe
            out.push(reading);
        }
        return out;
    }

    _measure(host, target, now) {
        const ended = target.startedAt !== null && !target.proc.running;
        // `ping` resolves the name only when it starts: without answers, start it again, since
        // the address behind the name (or the network) may have changed.
        const patience = Math.max(RETRY_US, SILENCE * this._interval * 1e6);
        const unanswered = target.startedAt !== null && !ended &&
            now - Math.max(target.startedAt, target.answeredAt ?? 0) >= patience;
        if (unanswered)
            target.failed = true;
        if (target.startedAt === null || unanswered || (ended && now - target.startedAt >= RETRY_US))
            this._start(host, target, now);
        const s = target.window.stats(now, this._windowUs);
        const quietSince = target.heardAt ?? target.startedAt;
        const silent = now - quietSince > SILENCE * this._interval * 1e6;
        if (ended || silent)
            target.failed = true; // until an answer arrives, so retries do not make it flicker
        if (target.failed) // no probe to count: one failed bar per ping interval
            return {last: null, avg: null, loss: 100, failed: true, sequence: `silent ${Math.floor(now / (this._interval * 1e6))}`};
        return {...s, failed: s.loss !== null && s.last === null, sequence: `${target.window.added}`};
    }

    idle() {
        for (const target of this._targets.values())
            this._stop(target);
    }

    /** After a suspend the old probes say nothing about the connection now. */
    resetBaselines() {
        for (const target of this._targets.values()) {
            this._stop(target);
            target.window.clear();
        }
    }

    destroy() {
        for (const target of this._targets.values())
            target.proc.destroy();
        this._targets.clear();
    }
}
