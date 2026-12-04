// AMD GPU provider (amdgpu sysfs, research.md R9). No external tools.
import {listGpus, isSuspended, gpuSource, reading, int} from '../gpu-common.js';
import {convertAmd} from './parse.js';

const FILES = {
    usage: g => `${g.dev}/gpu_busy_percent`,
    vram_used: g => `${g.dev}/mem_info_vram_used`,
    vram_total: g => `${g.dev}/mem_info_vram_total`,
    temperature: g => g.hwmon && `${g.hwmon}/temp1_input`,
    frequency: g => g.hwmon && `${g.hwmon}/freq1_input`,
    power: g => g.hwmon && g.powerFile,
    fan: g => g.hwmon && `${g.hwmon}/fan1_input`,
};

export class AmdGpuProvider {
    constructor({io}) {
        this._io = io;
        this._gpus = new Map(); // pci → gpu (+hwmon)
        this._known = new Map(); // pci → {gpu, readings} from the last active discovery
    }

    get category() {
        return 'gpu';
    }

    async discover(cancellable = null) {
        const gpus = (await listGpus(this._io, cancellable)).filter(g => g.vendor === 'amd');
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
            const hw = (await this._io.listDir(`${g.dev}/hwmon`, cancellable) ?? [])[0];
            g.hwmon = hw ? `${g.dev}/hwmon/${hw}` : null;
            if (g.hwmon) {
                const files = await this._io.listDir(g.hwmon, cancellable) ?? [];
                g.powerFile = files.includes('power1_average') ? `${g.hwmon}/power1_average`
                    : files.includes('power1_input') ? `${g.hwmon}/power1_input` : null;
            }
            const present = await Promise.all(Object.entries(FILES).map(async ([m, f]) => {
                const path = f(g);
                return path && await this._io.exists(path, cancellable) ? m : null;
            }));
            const readings = present.filter(Boolean).map(m => reading(g.pci, m));
            this._gpus.set(g.pci, g);
            this._known.set(g.pci, {gpu: g, readings});
            sources.push(gpuSource(g, readings));
        }
        return sources;
    }

    async update(wanted, _now, cancellable = null) {
        const want = [...wanted].filter(id => id.startsWith('gpu/'));
        const out = [];
        const byPci = new Map();
        for (const id of want) {
            const [, pci, metric] = id.split('/');
            if (!this._gpus.has(pci))
                continue;
            if (!byPci.has(pci))
                byPci.set(pci, []);
            byPci.get(pci).push(metric);
        }
        await Promise.all([...byPci].map(async ([pci, metrics]) => {
            const g = this._gpus.get(pci);
            const sourceId = `gpu/${pci}`;
            if (await isSuspended(this._io, g, cancellable)) {
                for (const m of metrics)
                    out.push({id: `${sourceId}/${m}`, sourceId, value: null, available: false, sourceState: 'sleeping'});
                return;
            }
            await Promise.all(metrics.map(async m => {
                const path = FILES[m]?.(g);
                const value = convertAmd(m, path ? int(await this._io.readText(path, cancellable)) : null);
                out.push({id: `${sourceId}/${m}`, sourceId, value, available: value !== null, sourceState: 'active'});
            }));
        }));
        return out;
    }

    resetBaselines() {}

    destroy() {
        this._gpus.clear();
        this._known.clear();
        this._io = null;
    }
}
