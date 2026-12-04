// Battery provider (research.md R8): every system battery (scope != Device) + AC adapter.
import {_} from '../../core/i18n.js';
import {escapeSegment} from '../../core/ids.js';
import {parseBattery, smooth} from './parse.js';

const BASE = '/sys/class/power_supply';
const ATTRS = ['status', 'capacity', 'energy_now', 'energy_full', 'energy_full_design', 'power_now',
    'charge_now', 'charge_full', 'charge_full_design', 'current_now', 'voltage_now', 'cycle_count'];

const FIELDS = [
    ['percent', () => _('Charge'), 'percent', '%', 100],
    ['state', () => _('State'), 'state', ''],
    ['time', () => _('Time remaining'), 'duration', 's'],
    ['power', () => _('Power'), 'power', 'W'],
    ['voltage', () => _('Voltage'), 'voltage', 'V'],
    ['health', () => _('Health'), 'percent', '%', 100],
    ['cycles', () => _('Cycles'), 'count', ''],
];

export class BatteryProvider {
    constructor({io}) {
        this._io = io;
        this._batteries = new Map(); // segment → name
        this._ac = null;
        this._timeBuf = new Map();
    }

    get category() {
        return 'battery';
    }

    async _attrs(name, cancellable) {
        const values = await Promise.all(ATTRS.map(a => this._io.readText(`${BASE}/${name}/${a}`, cancellable)));
        return Object.fromEntries(ATTRS.map((a, i) => [a, values[i]]));
    }

    async discover(cancellable = null) {
        const entries = await this._io.listDir(BASE, cancellable) ?? [];
        this._batteries.clear();
        this._ac = null;
        const sources = [];
        for (const name of entries) {
            const [type, scope] = await Promise.all(['type', 'scope'].map(a =>
                this._io.readText(`${BASE}/${name}/${a}`, cancellable).then(t => t?.trim())));
            if (type === 'Mains' && !this._ac) {
                this._ac = name;
                sources.push({id: 'battery/ac', category: 'battery', label: _('AC adapter'), meta: {name},
                    readings: [{id: 'battery/ac/online', label: _('Power supply'), rawLabel: name, kind: 'state', unit: '', pinnable: true}]});
            }
            if (type !== 'Battery' || scope === 'Device')
                continue;
            const seg = escapeSegment(name);
            const b = parseBattery(await this._attrs(name, cancellable));
            this._batteries.set(seg, name);
            const readings = FIELDS
                .filter(([key]) => key === 'time' || key === 'state' || b[key] !== null)
                .map(([key, label, kind, unit, scaleMax]) => ({
                    id: `battery/${seg}/${key}`, label: label(), rawLabel: key, kind, unit, scaleMax, pinnable: true,
                }));
            sources.push({id: `battery/${seg}`, category: 'battery', label: _('Battery %s').replace('%s', name), meta: {name}, readings});
        }
        return sources;
    }

    async update(wanted, _now, cancellable = null) {
        const want = [...wanted].filter(id => id.startsWith('battery/'));
        if (!want.length)
            return [];
        const segs = [...new Set(want.map(id => id.split('/')[1]))];
        const data = new Map(await Promise.all(segs.map(async seg => {
            if (seg === 'ac') {
                const online = this._ac ? (await this._io.readText(`${BASE}/${this._ac}/online`, cancellable))?.trim() : null;
                return [seg, online === null || online === undefined ? null : {online: online === '1' ? 'online' : 'offline'}];
            }
            const name = this._batteries.get(seg);
            if (!name)
                return [seg, null];
            const b = parseBattery(await this._attrs(name, cancellable));
            if (!this._timeBuf.has(seg))
                this._timeBuf.set(seg, []);
            const buf = this._timeBuf.get(seg);
            if (b.time === null)
                buf.length = 0; // charging state changed / full: restart the average
            b.time = b.time === null ? null : smooth(buf, b.time);
            return [seg, b];
        })));
        return want.map(id => {
            const [, seg, key] = id.split('/');
            const value = data.get(seg)?.[key] ?? null;
            return {id, sourceId: `battery/${seg}`, value,
                available: data.get(seg) !== null && (value !== null || key === 'time')};
        });
    }

    resetBaselines() {
        this._timeBuf.clear();
    }

    destroy() {
        this._timeBuf.clear();
        this._batteries.clear();
        this._io = null;
    }
}
