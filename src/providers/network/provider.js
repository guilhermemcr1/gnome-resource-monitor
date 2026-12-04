// Network provider: per-interface and total rates (research.md R5).
import {_} from '../../core/i18n.js';
import {escapeSegment} from '../../core/ids.js';
import {parseNetDev, rate} from './parse.js';

const rateReading = (id, label, rawLabel) => ({id, label, rawLabel, kind: 'rate', unit: 'B/s', pinnable: true});

export class NetworkProvider {
    constructor({io}) {
        this._io = io;
        this._prev = new Map(); // iface → {rx, tx, mono}
        this._physical = new Set();
    }

    get category() {
        return 'network';
    }

    async discover(cancellable = null) {
        const ifaces = await this._io.listDir('/sys/class/net', cancellable);
        if (!ifaces)
            return [];
        const physical = await Promise.all(ifaces.map(i => this._io.exists(`/sys/class/net/${i}/device`, cancellable)));
        this._physical = new Set(ifaces.filter((_i, k) => physical[k]));
        const sources = [{
            id: 'net/total', category: 'network', label: _('All interfaces'), meta: {physical: true},
            readings: [rateReading('net/total/rx', _('Download'), 'rx'), rateReading('net/total/tx', _('Upload'), 'tx')],
        }];
        ifaces.forEach((iface, k) => {
            const seg = escapeSegment(iface);
            sources.push({
                id: `net/${seg}`, category: 'network', label: iface, meta: {physical: physical[k], iface},
                readings: [
                    rateReading(`net/${seg}/rx`, _('Download'), `${iface} rx`),
                    rateReading(`net/${seg}/tx`, _('Upload'), `${iface} tx`),
                ],
            });
        });
        return sources;
    }

    async update(wanted, now, cancellable = null) {
        const want = [...wanted].filter(id => id.startsWith('net/'));
        if (!want.length)
            return [];
        const text = await this._io.readText('/proc/net/dev', cancellable);
        const rates = new Map();
        let totRx = null, totTx = null;
        for (const {iface, rx, tx} of parseNetDev(text)) {
            const prev = this._prev.get(iface);
            const dt = prev ? now.mono - prev.mono : 0;
            const r = {rx: rate(prev?.rx, rx, dt), tx: rate(prev?.tx, tx, dt)};
            this._prev.set(iface, {rx, tx, mono: now.mono});
            rates.set(escapeSegment(iface), r);
            if (this._physical.has(iface)) {
                if (r.rx !== null)
                    totRx = (totRx ?? 0) + r.rx;
                if (r.tx !== null)
                    totTx = (totTx ?? 0) + r.tx;
            }
        }
        if (text !== null)
            rates.set('total', {rx: totRx, tx: totTx});
        const out = [];
        for (const id of want) {
            const [, seg, dir] = id.split('/');
            const r = rates.get(seg);
            out.push({id, sourceId: `net/${seg}`, value: r?.[dir] ?? null, available: !!r});
        }
        // New interfaces are picked up by the registry's periodic rescan (research.md R7).
        return out;
    }

    resetBaselines() {
        this._prev.clear();
    }

    destroy() {
        this._prev.clear();
        this._io = null;
    }
}
