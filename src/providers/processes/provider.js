// Top processes provider (research.md R10, FR-013). Reads /proc only while the menu
// is open (the only time `processes/top` is demanded). discover() never lists PIDs.
// Produces data-model.md ProcessEntry.cpuPercent (null on the first cycle) and
// ProcessEntry.rssBytes; data-model.md Reading.pinnable is false for this category.
import {_} from '../../core/i18n.js';
import {mapLimit} from '../../core/io.js';
import {parseProcStat, cpuTimes} from '../cpu/parse.js';
import {parsePidStat, pageSizeFrom, processCpuPercent, topN} from './parse.js';

const ID = 'processes/top';
const BATCH = 16; // more at once would finish together and hold the Shell
const N = 5;

export class ProcessesProvider {
    constructor({io}) {
        this._io = io;
        this._prev = new Map(); // pid → ticks
        this._prevTotal = null;
        this._pageSize = null;
    }

    get category() {
        return 'processes';
    }

    async discover(_cancellable = null) {
        return [{
            id: 'processes', category: 'processes', label: _('Processes'),
            readings: [{id: ID, label: _('Top processes'), rawLabel: 'top', kind: 'text', unit: '', pinnable: false}],
        }];
    }

    async update(wanted, _now, cancellable = null) {
        if (!wanted.has(ID))
            return [];
        if (this._pageSize === null) {
            const [status, statm] = await Promise.all([
                this._io.readText('/proc/self/status', cancellable),
                this._io.readText('/proc/self/statm', cancellable),
            ]);
            this._pageSize = pageSizeFrom(status, statm);
        }
        const [entries, statText] = await Promise.all([
            this._io.listDir('/proc', cancellable),
            this._io.readText('/proc/stat', cancellable),
        ]);
        const stat = parseProcStat(statText);
        if (!entries || !stat.total)
            return [{id: ID, sourceId: 'processes', value: null, available: false}];
        const total = cpuTimes(stat.total).total;
        const nCpu = Math.max(1, stat.cores.length);
        const pids = entries.filter(e => /^\d+$/.test(e));
        const stats = await mapLimit(pids, BATCH, pid => this._io.readText(`/proc/${pid}/stat`, cancellable).then(parsePidStat));

        const next = new Map();
        const list = [];
        for (const s of stats) {
            if (!s)
                continue; // vanished while reading
            next.set(s.pid, s.ticks);
            list.push({
                pid: s.pid,
                name: s.name,
                cpuPercent: this._prevTotal === null ? null
                    : processCpuPercent(this._prev.get(s.pid), s.ticks, this._prevTotal, total, nCpu),
                rssBytes: s.rssPages * this._pageSize,
            });
        }
        this._prev = next;
        this._prevTotal = total;
        return [{
            id: ID, sourceId: 'processes', available: true,
            value: {cpu: topN(list, 'cpuPercent', N), ram: topN(list, 'rssBytes', N)},
        }];
    }

    /** Menu closed: the next opening starts over instead of averaging since the last one. */
    idle() {
        this.resetBaselines();
    }

    resetBaselines() {
        this._prev.clear();
        this._prevTotal = null;
    }

    destroy() {
        this.resetBaselines();
        this._io = null;
    }
}
