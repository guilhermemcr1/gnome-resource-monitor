// hwmon provider: every sensor the kernel exposes under /sys/class/hwmon (research.md R7).
import {hwmonSourceId} from '../../core/ids.js';
import {SENSOR_TYPES, groupSensors, attrFile, convert, chipLabel, defaultLabel} from './parse.js';

const BASE = '/sys/class/hwmon';
const PCI = /^[0-9a-f]{4}:[0-9a-f]{2}:[0-9a-f]{2}\.[0-9a-f]$/i;

/** FR-027: a chip on a runtime-suspended PCI device (e.g. a dGPU) must not be read. */
async function pciSuspended(io, base, device, cancellable) {
    if (!device || !PCI.test(device))
        return false;
    return (await io.readText(`${base}/device/power/runtime_status`, cancellable))?.trim() === 'suspended';
}

export class HwmonProvider {
    constructor({io}) {
        this._io = io;
        this._paths = new Map(); // readingId → {path, type, extra}
        this._chips = new Map(); // sourceId → {base, device}
        this._known = new Map(); // sourceId → {source, paths} from the last awake discovery
    }

    get category() {
        return 'sensors';
    }

    async discover(cancellable = null) {
        const entries = await this._io.listDir(BASE, cancellable);
        if (!entries)
            return [];
        const sources = await Promise.all(entries.map(e => this._discoverChip(`${BASE}/${e}`, cancellable)));
        this._paths = new Map(sources.filter(Boolean).flatMap(s => s._paths));
        this._chips = new Map(sources.filter(Boolean).map(s => [s.id, s._chip]));
        return sources.filter(s => s && s.readings.length).map(({_paths, _chip, ...s}) => s);
    }

    async _discoverChip(base, cancellable) {
        let dir = base;
        let name = (await this._io.readText(`${base}/name`, cancellable))?.trim();
        if (!name) {
            name = (await this._io.readText(`${base}/device/name`, cancellable))?.trim();
            dir = `${base}/device`;
        }
        if (!name)
            return null;
        const device = await this._io.readLinkBasename(`${base}/device`, cancellable);
        const sourceId = hwmonSourceId(name, device);
        const chip = {base, device};
        if (await pciSuspended(this._io, base, device, cancellable)) {
            const known = this._known.get(sourceId);
            return known ? {...known.source, state: 'sleeping', _paths: known.paths, _chip: chip}
                : null;
        }
        const files = await this._io.listDir(dir, cancellable) ?? [];
        const readings = [];
        const paths = [];
        for (const sensor of groupSensors(files)) {
            const t = SENSOR_TYPES[sensor.type];
            const id = `${sourceId}/${sensor.key}/${t.metric}`;
            const custom = sensor.suffixes.has('label')
                ? (await this._io.readText(`${dir}/${sensor.key}_label`, cancellable))?.trim() : null;
            const rawLabel = custom || sensor.key;
            const label = custom || defaultLabel(sensor.type, sensor.index);
            let scaleMax = t.unit === '%' ? 100 : undefined;
            if (sensor.type === 'temp') {
                const limit = sensor.suffixes.has('crit') ? 'crit' : sensor.suffixes.has('max') ? 'max' : null;
                const v = limit ? convert('temp', await this._io.readText(`${dir}/${sensor.key}_${limit}`, cancellable)) : null;
                scaleMax = v && v > 0 && v < 200 ? v : 100;
            }
            readings.push({id, label, rawLabel, kind: t.kind, unit: t.unit, scaleMax, pinnable: true});
            paths.push([id, {path: `${dir}/${attrFile(sensor)}`, type: sensor.type, dir, sensor}]);
        }
        const source = {id: sourceId, category: 'sensors', label: chipLabel(name), meta: {chip: name, device}, readings};
        this._known.set(sourceId, {source, paths});
        return {...source, _paths: paths, _chip: chip};
    }

    async update(wanted, _now, cancellable = null) {
        const want = [...wanted].filter(id => id.startsWith('hwmon/'));
        if (!want.length)
            return [];
        const sourceIds = [...new Set(want.map(id => id.split('/').slice(0, 2).join('/')))];
        const asleep = new Set((await Promise.all(sourceIds.map(async sid => {
            const c = this._chips.get(sid);
            return c && await pciSuspended(this._io, c.base, c.device, cancellable) ? sid : null;
        }))).filter(Boolean));
        return Promise.all(want.map(async id => {
            const p = this._paths.get(id);
            const sourceId = id.split('/').slice(0, 2).join('/');
            if (asleep.has(sourceId))
                return {id, sourceId, value: null, available: false, sourceState: 'sleeping'};
            if (!p)
                return {id, sourceId, value: null, available: false};
            const value = convert(p.type, await this._io.readText(p.path, cancellable));
            return {id, sourceId, value, available: value !== null, ...await this._extra(p, cancellable)};
        }));
    }

    /** pwmN_enable = 0 means "no control, full speed" → report 100% (max). */
    async _extra(p, cancellable) {
        if (p.type !== 'pwm' || !p.sensor.suffixes.has('enable'))
            return {};
        const enable = (await this._io.readText(`${p.dir}/${p.sensor.key}_enable`, cancellable))?.trim();
        return enable === '0' ? {value: 100, max: true} : {};
    }

    resetBaselines() {}

    destroy() {
        this._paths.clear();
        this._chips.clear();
        this._known.clear();
        this._io = null;
    }
}
