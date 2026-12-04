// Filesystem space provider (research.md R6). Only demanded mounts are queried.
import {_} from '../../core/i18n.js';
import {mountSegment} from '../../core/ids.js';
import {parseMounts, localMounts} from './parse.js';

export class FilesystemProvider {
    constructor({io}) {
        this._io = io;
        this._mounts = new Map(); // segment → mountpoint
    }

    get category() {
        return 'disk';
    }

    async discover(cancellable = null) {
        const mounts = localMounts(parseMounts(await this._io.readText('/proc/self/mounts', cancellable)));
        this._mounts = new Map(mounts.map(m => [mountSegment(m.mountpoint), m.mountpoint]));
        return mounts.map(m => {
            const seg = mountSegment(m.mountpoint);
            return {
                id: `fs/${seg}`, category: 'disk', label: m.mountpoint, meta: {fstype: m.fstype, device: m.device},
                readings: [
                    {id: `fs/${seg}/percent`, label: _('Space used'), rawLabel: 'percent', kind: 'percent', unit: '%', scaleMax: 100, pinnable: true},
                    {id: `fs/${seg}/used`, label: _('Used'), rawLabel: 'used', kind: 'bytes', unit: 'B', pinnable: true},
                    {id: `fs/${seg}/free`, label: _('Free'), rawLabel: 'free', kind: 'bytes', unit: 'B', pinnable: true},
                ],
            };
        });
    }

    async update(wanted, _now, cancellable = null) {
        const want = [...wanted].filter(id => id.startsWith('fs/'));
        if (!want.length)
            return [];
        const segs = [...new Set(want.map(id => id.split('/')[1]))];
        const infos = new Map(await Promise.all(segs.map(async seg => {
            const mp = this._mounts.get(seg);
            return [seg, mp ? await this._io.filesystemInfo(mp, cancellable) : null];
        })));
        return want.map(id => {
            const [, seg, f] = id.split('/');
            const info = infos.get(seg);
            let value = null;
            if (info?.size > 0)
                value = f === 'percent' ? 100 * info.used / info.size : info[f];
            return {id, sourceId: `fs/${seg}`, value, available: value !== null,
                scaleMax: f !== 'percent' && info ? info.size : 100};
        });
    }

    resetBaselines() {}

    destroy() {
        this._mounts.clear();
        this._io = null;
    }
}
