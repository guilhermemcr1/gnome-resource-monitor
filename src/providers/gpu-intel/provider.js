// Intel GPU provider (i915 / xe, research.md R9). Usage is approximated from the
// RC6 / gt-idle residency counters (readable without root) and labeled as such.
import {_} from '../../core/i18n.js';
import {listGpus, isSuspended, gpuSource, reading, int} from '../gpu-common.js';
import {intelBusy} from './parse.js';

async function firstExisting(io, paths, cancellable) {
    for (const p of paths) {
        if (await io.exists(p, cancellable))
            return p;
    }
    return null;
}

export class IntelGpuProvider {
    constructor({io}) {
        this._io = io;
        this._gpus = new Map();
        this._known = new Map(); // pci → {gpu, readings} from the last active discovery
        this._prev = new Map(); // pci → {idle, mono}
    }

    get category() {
        return 'gpu';
    }

    async discover(cancellable = null) {
        const gpus = (await listGpus(this._io, cancellable)).filter(g => g.vendor === 'intel');
        this._gpus.clear();
        const sources = [];
        for (const g of gpus) {
            if (await isSuspended(this._io, g, cancellable)) {
                // Keep what we learned while it was awake so pinned readings survive (FR-027).
                const known = this._known.get(g.pci);
                this._gpus.set(g.pci, known?.gpu ?? g);
                sources.push(gpuSource(g, known?.readings ?? [], {state: 'sleeping'}));
                continue;
            }
            g.idleFile = await firstExisting(this._io, [
                `${g.cardPath}/gt/gt0/rc6_residency_ms`,
                `${g.dev}/tile0/gt0/gtidle/idle_residency_ms`,
            ], cancellable);
            g.freqFile = await firstExisting(this._io, [
                `${g.cardPath}/gt/gt0/rps_act_freq_mhz`,
                `${g.cardPath}/gt_act_freq_mhz`,
                `${g.dev}/tile0/gt0/freq0/act_freq`,
            ], cancellable);
            const hw = (await this._io.listDir(`${g.dev}/hwmon`, cancellable) ?? [])[0];
            g.hwmon = hw ? `${g.dev}/hwmon/${hw}` : null;
            const hwFiles = g.hwmon ? await this._io.listDir(g.hwmon, cancellable) ?? [] : [];
            const readings = [];
            if (g.idleFile)
                readings.push(reading(g.pci, 'usage', {label: _('Usage (approx.)')}));
            if (g.freqFile)
                readings.push(reading(g.pci, 'frequency'));
            if (hwFiles.includes('temp1_input'))
                readings.push(reading(g.pci, 'temperature'));
            if (hwFiles.includes('power1_input'))
                readings.push(reading(g.pci, 'power'));
            this._gpus.set(g.pci, g);
            this._known.set(g.pci, {gpu: g, readings});
            sources.push(gpuSource(g, readings));
        }
        return sources;
    }

    async update(wanted, now, cancellable = null) {
        const out = [];
        const byPci = new Map();
        for (const id of wanted) {
            const [cat, pci, metric] = id.split('/');
            if (cat !== 'gpu' || !this._gpus.has(pci))
                continue;
            if (!byPci.has(pci))
                byPci.set(pci, []);
            byPci.get(pci).push(metric);
        }
        await Promise.all([...byPci].map(async ([pci, metrics]) => {
            const g = this._gpus.get(pci);
            const sourceId = `gpu/${pci}`;
            if (await isSuspended(this._io, g, cancellable)) {
                this._prev.delete(pci);
                for (const m of metrics)
                    out.push({id: `${sourceId}/${m}`, sourceId, value: null, available: false, sourceState: 'sleeping'});
                return;
            }
            for (const m of metrics) {
                let value = null;
                if (m === 'usage' && g.idleFile) {
                    const idle = int(await this._io.readText(g.idleFile, cancellable));
                    const prev = this._prev.get(pci);
                    value = intelBusy(prev?.idle, idle, prev?.mono, now.mono);
                    this._prev.set(pci, {idle, mono: now.mono});
                    out.push({id: `${sourceId}/${m}`, sourceId, value, available: idle !== null, sourceState: 'active'});
                    continue;
                }
                if (m === 'frequency' && g.freqFile) {
                    const mhz = int(await this._io.readText(g.freqFile, cancellable));
                    value = mhz === null ? null : mhz * 1e6;
                } else if (m === 'temperature' && g.hwmon) {
                    const v = int(await this._io.readText(`${g.hwmon}/temp1_input`, cancellable));
                    value = v === null ? null : v / 1000;
                } else if (m === 'power' && g.hwmon) {
                    const v = int(await this._io.readText(`${g.hwmon}/power1_input`, cancellable));
                    value = v === null ? null : v / 1e6;
                }
                out.push({id: `${sourceId}/${m}`, sourceId, value, available: value !== null, sourceState: 'active'});
            }
        }));
        return out;
    }

    resetBaselines() {
        this._prev.clear();
    }

    destroy() {
        this._prev.clear();
        this._gpus.clear();
        this._known.clear();
        this._io = null;
    }
}
