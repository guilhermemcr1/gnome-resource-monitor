// NVIDIA (proprietary driver) provider via ONE long-running `nvidia-smi -lms` process
// (research.md R9; justified in plan.md Complexity Tracking).
// The process runs only while an NVIDIA reading is demanded AND the GPU is active:
// nvidia-smi would wake a runtime-suspended dGPU (FR-027).
import GLib from 'gi://GLib';
import {_} from '../../core/i18n.js';
import {LineProcess} from '../../core/subprocess.js';
import {listGpus, isSuspended, gpuSource, reading} from '../gpu-common.js';
import {parseSmiLine, SMI_QUERY} from './parse.js';

const METRICS = ['usage', 'vram_used', 'vram_total', 'temperature', 'frequency', 'power', 'fan'];

export class NvidiaGpuProvider {
    constructor({io, findProgram = name => GLib.find_program_in_path(name)}) {
        this._io = io;
        this._findProgram = findProgram;
        this._smi = null;
        this._gpus = new Map();
        this._latest = new Map(); // pci → parsed line
        this._intervalMs = 2000;
        this._proc = new LineProcess({
            onLine: line => {
                const v = parseSmiLine(line);
                if (!v)
                    return;
                const first = !this._latest.has(v.pci);
                this._latest.set(v.pci, v);
                if (first)
                    this.onFirstReading?.();
            },
            onExit: () => this._latest.clear(),
        });
    }

    get category() {
        return 'gpu';
    }

    get running() {
        return this._proc.running;
    }

    setInterval(seconds) {
        const ms = Math.max(1000, Math.round(seconds * 1000));
        if (ms === this._intervalMs)
            return;
        this._intervalMs = ms;
        if (this._proc.running)
            this._start(); // restart with the new cadence
    }

    async discover(cancellable = null) {
        const gpus = (await listGpus(this._io, cancellable)).filter(g => g.vendor === 'nvidia' && g.driver === 'nvidia');
        this._smi = this._findProgram('nvidia-smi');
        this._gpus = new Map(gpus.map(g => [g.pci, g]));
        const asleep = await Promise.all(gpus.map(g => isSuspended(this._io, g, cancellable)));
        return gpus.map((g, i) => {
            if (!this._smi) {
                return gpuSource(g, [], {
                    state: 'unsupported',
                    stateReason: _('not supported — install nvidia-smi (NVIDIA driver utilities)'),
                });
            }
            const readings = METRICS.map(m => reading(g.pci, m, m === 'fan' ? {kind: 'fan_duty', unit: '%', scaleMax: 100} : {}));
            return gpuSource(g, readings, asleep[i] ? {state: 'sleeping'} : {});
        });
    }

    _start() {
        this._latest.clear();
        this._proc.start([this._smi, `--query-gpu=${SMI_QUERY}`, '--format=csv,noheader,nounits',
            '-lms', String(this._intervalMs)]);
    }

    async update(wanted, _now, cancellable = null) {
        const want = [...wanted].filter(id => this._gpus.has(id.split('/')[1]));
        if (!want.length) {
            this.idle();
            return [];
        }
        const pcis = [...new Set(want.map(id => id.split('/')[1]))];
        const asleep = new Map(await Promise.all(pcis.map(async pci =>
            [pci, await isSuspended(this._io, this._gpus.get(pci), cancellable)])));
        const anyActive = [...asleep.values()].some(s => !s);
        if (!anyActive || !this._smi)
            this._proc.stop();
        else if (!this._proc.running)
            this._start();

        return want.map(id => {
            const [, pci, metric] = id.split('/');
            const sourceId = `gpu/${pci}`;
            if (asleep.get(pci))
                return {id, sourceId, value: null, available: false, sourceState: 'sleeping'};
            const data = this._latest.get(pci);
            if (!data)
                return {id, sourceId, value: null, available: true, sourceState: 'active'}; // waiting for first line
            const value = data[metric] ?? null;
            return {id, sourceId, value, available: value !== null, sourceState: 'active'};
        });
    }

    /** No NVIDIA reading demanded this cycle: stop the process (constitution II). */
    idle() {
        if (this._proc.running)
            this._proc.stop();
    }

    resetBaselines() {}

    destroy() {
        this._proc.destroy();
        this._latest.clear();
        this._gpus.clear();
        this._io = null;
    }
}
