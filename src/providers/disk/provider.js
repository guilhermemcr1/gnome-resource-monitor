// Disk I/O provider (research.md R6) + disk temperature from the matching hwmon (FR-008).
import {_} from '../../core/i18n.js';
import {escapeSegment} from '../../core/ids.js';
import {rate} from '../network/parse.js';
import {parseDiskstats, isWholeDisk} from './parse.js';

const rateReading = (id, label) => ({id, label, rawLabel: label, kind: 'rate', unit: 'B/s', pinnable: true});

export class DiskProvider {
    constructor({io}) {
        this._io = io;
        this._disks = [];
        this._prev = new Map();
        this._tempPaths = new Map(); // readingId → hwmon temp file
    }

    get category() {
        return 'disk';
    }

    async discover(cancellable = null) {
        const block = await this._io.listDir('/sys/block', cancellable);
        if (!block)
            return [];
        this._disks = block.filter(n => isWholeDisk(n, block));
        const tempByDevice = await this._hwmonTemps(cancellable);
        const sources = [{
            id: 'disk/total', category: 'disk', label: _('All disks'),
            readings: [rateReading('disk/total/read', _('Read')), rateReading('disk/total/write', _('Write'))],
        }];
        this._tempPaths.clear();
        for (const dev of this._disks) {
            const seg = escapeSegment(dev);
            const readings = [rateReading(`disk/${seg}/read`, _('Read')), rateReading(`disk/${seg}/write`, _('Write'))];
            const ctrl = await this._io.readLinkBasename(`/sys/block/${dev}/device`, cancellable);
            const temp = ctrl ? tempByDevice.get(ctrl) : null;
            if (temp) {
                const id = `disk/${seg}/temperature`;
                readings.push({id, label: _('Temperature'), rawLabel: 'temp1', kind: 'temperature', unit: '°C', scaleMax: temp.max, pinnable: true});
                this._tempPaths.set(id, temp.path);
            }
            sources.push({id: `disk/${seg}`, category: 'disk', label: dev, meta: {device: dev}, readings});
        }
        return sources;
    }

    /** device basename → first temp sensor of an nvme/drivetemp hwmon */
    async _hwmonTemps(cancellable) {
        const map = new Map();
        const entries = await this._io.listDir('/sys/class/hwmon', cancellable) ?? [];
        await Promise.all(entries.map(async e => {
            const base = `/sys/class/hwmon/${e}`;
            const name = (await this._io.readText(`${base}/name`, cancellable))?.trim();
            if (name !== 'nvme' && name !== 'drivetemp')
                return;
            const device = await this._io.readLinkBasename(`${base}/device`, cancellable);
            const crit = parseInt(await this._io.readText(`${base}/temp1_crit`, cancellable) ?? '', 10);
            if (device)
                map.set(device, {path: `${base}/temp1_input`, max: crit > 0 && crit < 200000 ? crit / 1000 : 100});
        }));
        return map;
    }

    async update(wanted, now, cancellable = null) {
        const want = [...wanted].filter(id => id.startsWith('disk/'));
        if (!want.length)
            return [];
        const out = [];
        const rateIds = want.filter(id => /\/(read|write)$/.test(id));
        if (rateIds.length) {
            const stats = parseDiskstats(await this._io.readText('/proc/diskstats', cancellable));
            const rates = new Map();
            let totR = null, totW = null;
            for (const d of stats) {
                if (!this._disks.includes(d.name))
                    continue;
                const prev = this._prev.get(d.name);
                const dt = prev ? now.mono - prev.mono : 0;
                const r = {read: rate(prev?.readBytes, d.readBytes, dt), write: rate(prev?.writeBytes, d.writeBytes, dt)};
                this._prev.set(d.name, {...d, mono: now.mono});
                rates.set(escapeSegment(d.name), r);
                if (r.read !== null)
                    totR = (totR ?? 0) + r.read;
                if (r.write !== null)
                    totW = (totW ?? 0) + r.write;
            }
            if (stats.length)
                rates.set('total', {read: totR, write: totW});
            for (const id of rateIds) {
                const [, seg, dir] = id.split('/');
                const r = rates.get(seg);
                out.push({id, sourceId: `disk/${seg}`, value: r?.[dir] ?? null, available: !!r});
            }
        }
        await Promise.all(want.filter(id => id.endsWith('/temperature')).map(async id => {
            const path = this._tempPaths.get(id);
            const raw = path ? parseInt(await this._io.readText(path, cancellable) ?? '', 10) : NaN;
            const value = Number.isFinite(raw) ? raw / 1000 : null;
            out.push({id, sourceId: id.split('/').slice(0, 2).join('/'), value, available: value !== null});
        }));
        return out;
    }

    resetBaselines() {
        this._prev.clear();
    }

    destroy() {
        this._prev.clear();
        this._tempPaths.clear();
        this._io = null;
    }
}
