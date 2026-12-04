// ACPI fan provider: /sys/class/thermal/cooling_device* with type "Fan".
// Gives "level X of Y" (often just on/off) and RPM when fan_speed_rpm exists.
import {_} from '../../core/i18n.js';
import {escapeSegment} from '../../core/ids.js';
import {parseAcpiFan} from './parse.js';

const BASE = '/sys/class/thermal';

export class AcpiFanProvider {
    constructor({io}) {
        this._io = io;
        this._fans = new Map(); // segment → cooling device dir
    }

    get category() {
        return 'sensors';
    }

    async _read(dir, cancellable) {
        const [type, cur, max, rpm] = await Promise.all(['type', 'cur_state', 'max_state', 'device/fan_speed_rpm']
            .map(f => this._io.readText(`${dir}/${f}`, cancellable)));
        return parseAcpiFan({type, cur, max, rpm});
    }

    async discover(cancellable = null) {
        const entries = (await this._io.listDir(BASE, cancellable) ?? []).filter(e => e.startsWith('cooling_device'));
        const found = await Promise.all(entries.map(async e => {
            const dir = `${BASE}/${e}`;
            const type = (await this._io.readText(`${dir}/type`, cancellable))?.trim();
            if (type !== 'Fan')
                return null;
            const fan = await this._read(dir, cancellable);
            if (!fan)
                return null;
            const seg = escapeSegment(await this._io.readLinkBasename(`${dir}/device`, cancellable) ?? e);
            return {seg, dir, fan};
        }));
        this._fans.clear();
        const readings = [];
        found.filter(Boolean).forEach(({seg, dir, fan}, k) => {
            this._fans.set(seg, dir);
            const n = k + 1;
            readings.push({id: `acpifan/${seg}/level`, label: _('Fan %d (ACPI)').replace('%d', n), rawLabel: seg,
                kind: 'fan_level', unit: '', scaleMax: fan.max, pinnable: true, sourceId: `acpifan/${seg}`});
            if (fan.rpm !== null) {
                readings.push({id: `acpifan/${seg}/rpm`, label: _('Fan %d (ACPI)').replace('%d', n), rawLabel: seg,
                    kind: 'fan_speed', unit: 'RPM', pinnable: true, sourceId: `acpifan/${seg}`});
            }
        });
        if (!readings.length)
            return [];
        return [{id: 'acpifan', category: 'sensors', label: _('Fans (ACPI)'), meta: {}, readings}];
    }

    async update(wanted, _now, cancellable = null) {
        const want = [...wanted].filter(id => id.startsWith('acpifan/'));
        if (!want.length)
            return [];
        const segs = [...new Set(want.map(id => id.split('/')[1]))];
        const data = new Map(await Promise.all(segs.map(async seg => {
            const dir = this._fans.get(seg);
            return [seg, dir ? await this._read(dir, cancellable) : null];
        })));
        return want.map(id => {
            const [, seg, metric] = id.split('/');
            const fan = data.get(seg);
            const value = fan ? (metric === 'rpm' ? fan.rpm : fan.level) : null;
            return {id, sourceId: 'acpifan', value, available: value !== null, scaleMax: fan?.max};
        });
    }

    resetBaselines() {}

    destroy() {
        this._fans.clear();
        this._io = null;
    }
}
