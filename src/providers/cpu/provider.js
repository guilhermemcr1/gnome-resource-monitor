// CPU provider: total/per-core usage, frequency and load average (research.md R3).
import {_} from '../../core/i18n.js';
import {parseProcStat, cpuTimes, usagePercent, parseFreqKHz, parseLoadavg, parseCpuModel} from './parse.js';

const SOURCE = 'cpu';

export class CpuProvider {
    constructor({io}) {
        this._io = io;
        this._prev = new Map(); // 'total' | coreIndex → {idle,total}
        this._cores = [];
    }

    get category() {
        return 'cpu';
    }

    async discover(cancellable = null) {
        const [stat, info, load] = await Promise.all([
            this._io.readText('/proc/stat', cancellable),
            this._io.readText('/proc/cpuinfo', cancellable),
            this._io.readText('/proc/loadavg', cancellable),
        ]);
        const parsed = parseProcStat(stat);
        if (!parsed.total)
            return [];
        this._cores = parsed.cores.map(c => c.index);
        const pct = {kind: 'usage', unit: '%', scaleMax: 100, pinnable: true};
        const freq = {kind: 'frequency', unit: 'Hz', pinnable: true};
        const readings = [
            {id: 'cpu/total/usage', label: _('Usage'), rawLabel: 'cpu', ...pct},
            ...this._cores.map(i => ({id: `cpu/core${i}/usage`, label: _('Core %d').replace('%d', i), rawLabel: `cpu${i}`, ...pct})),
        ];
        const freqs = await Promise.all(this._cores.map(i =>
            this._io.exists(`/sys/devices/system/cpu/cpu${i}/cpufreq/scaling_cur_freq`, cancellable)));
        if (freqs.some(Boolean)) {
            readings.push({id: 'cpu/total/frequency', label: _('Frequency'), rawLabel: 'freq', ...freq});
            this._cores.forEach((i, k) => {
                if (freqs[k])
                    readings.push({id: `cpu/core${i}/frequency`, label: _('Core %d frequency').replace('%d', i), rawLabel: `cpu${i} freq`, ...freq});
            });
        }
        if (parseLoadavg(load)) {
            for (const n of [1, 5, 15])
                readings.push({id: `cpu/load/${n}`, label: _('Load average (%d min)').replace('%d', n), rawLabel: `load${n}`, kind: 'load', unit: '', pinnable: true});
        }
        return [{id: SOURCE, category: 'cpu', label: parseCpuModel(info) ?? _('Processor'), readings}];
    }

    async update(wanted, _now, cancellable = null) {
        const want = [...wanted];
        if (!want.length)
            return [];
        const out = [];
        if (want.some(id => id.endsWith('/usage')))
            out.push(...await this._usage(want, cancellable));
        if (want.some(id => id.endsWith('/frequency')))
            out.push(...await this._frequency(want, cancellable));
        if (want.some(id => id.startsWith('cpu/load/')))
            out.push(...await this._load(want, cancellable));
        return out;
    }

    async _usage(want, cancellable) {
        const parsed = parseProcStat(await this._io.readText('/proc/stat', cancellable));
        const results = new Map();
        if (parsed.total) {
            const cur = cpuTimes(parsed.total);
            results.set('cpu/total/usage', usagePercent(this._prev.get('total'), cur));
            this._prev.set('total', cur);
            for (const c of parsed.cores) {
                const t = cpuTimes(c.fields);
                results.set(`cpu/core${c.index}/usage`, usagePercent(this._prev.get(c.index), t));
                this._prev.set(c.index, t);
            }
        }
        return want.filter(id => id.endsWith('/usage')).map(id => ({
            id,
            sourceId: SOURCE,
            value: results.get(id) ?? null,
            available: results.has(id),
        }));
    }

    async _frequency(want, cancellable) {
        const needAll = want.includes('cpu/total/frequency');
        const cores = needAll ? this._cores
            : want.map(id => /^cpu\/core(\d+)\/frequency$/.exec(id)).filter(Boolean).map(m => Number(m[1]));
        const values = await Promise.all(cores.map(i =>
            this._io.readText(`/sys/devices/system/cpu/cpu${i}/cpufreq/scaling_cur_freq`, cancellable)
                .then(parseFreqKHz)));
        const byCore = new Map(cores.map((i, k) => [i, values[k]]));
        const valid = values.filter(v => v !== null);
        return want.filter(id => id.endsWith('/frequency')).map(id => {
            const m = /^cpu\/core(\d+)\/frequency$/.exec(id);
            const value = m ? byCore.get(Number(m[1])) ?? null
                : valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
            return {id, sourceId: SOURCE, value, available: value !== null};
        });
    }

    async _load(want, cancellable) {
        const load = parseLoadavg(await this._io.readText('/proc/loadavg', cancellable));
        return want.filter(id => id.startsWith('cpu/load/')).map(id => {
            const idx = {1: 0, 5: 1, 15: 2}[id.split('/')[2]];
            const value = load?.[idx] ?? null;
            return {id, sourceId: SOURCE, value, available: value !== null};
        });
    }

    resetBaselines() {
        this._prev.clear();
    }

    destroy() {
        this._prev.clear();
        this._io = null;
    }
}
