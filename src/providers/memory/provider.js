// Memory provider: RAM and swap (research.md R4).
import {_} from '../../core/i18n.js';
import {parseMeminfo, memoryUsage} from './parse.js';

const FIELDS = [
    ['percent', 'usage', '%'],
    ['used', 'bytes', 'B'],
    ['total', 'bytes', 'B'],
];

export class MemoryProvider {
    constructor({io}) {
        this._io = io;
    }

    get category() {
        return 'memory';
    }

    async discover(cancellable = null) {
        const usage = memoryUsage(parseMeminfo(await this._io.readText('/proc/meminfo', cancellable)));
        const sources = [];
        for (const [key, label] of [['ram', _('RAM')], ['swap', _('Swap')]]) {
            if (!usage[key])
                continue;
            sources.push({
                id: `memory/${key}`, category: 'memory', label,
                readings: FIELDS.map(([f, kind, unit]) => ({
                    id: `memory/${key}/${f}`,
                    label: {percent: _('Usage'), used: _('Used'), total: _('Total')}[f],
                    rawLabel: `${key} ${f}`, kind, unit, pinnable: true,
                    scaleMax: f === 'percent' ? 100 : undefined,
                })),
            });
        }
        return sources;
    }

    async update(wanted, _now, cancellable = null) {
        const want = [...wanted].filter(id => id.startsWith('memory/'));
        if (!want.length)
            return [];
        const usage = memoryUsage(parseMeminfo(await this._io.readText('/proc/meminfo', cancellable)));
        return want.map(id => {
            const [, key, f] = id.split('/');
            const value = usage[key]?.[f] ?? null;
            return {id, sourceId: `memory/${key}`, value, available: value !== null,
                scaleMax: f === 'used' ? usage[key]?.total : undefined};
        });
    }

    resetBaselines() {}

    destroy() {
        this._io = null;
    }
}
