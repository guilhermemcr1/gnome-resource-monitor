// Provider registry: discovery, Source state machine, demand computation and
// aggregated-ID resolution. See data-model.md (Source, Reading) and research.md R7/R11.
import * as ids from './ids.js';
import {byNameNumeric} from './sort.js';

export const CATEGORY_ORDER = ['cpu', 'memory', 'disk', 'network', 'ping', 'gpu', 'sensors', 'battery', 'processes'];
const RESCAN_US = 15_000_000;
const FAILURE_RESCAN_MIN_US = 5_000_000;

// Order used to resolve `sensor/cpu-temp` (contracts/metric-ids.md)
const CPU_TEMP_CANDIDATES = [
    {chip: 'coretemp', label: /^Package id 0$/},
    {chip: 'coretemp', label: null},
    {chip: 'k10temp', label: /^(Tctl|Tdie)$/},
    {chip: 'k10temp', label: null},
    {chip: 'zenpower', label: null},
    {chip: 'cpu_thermal', label: null},
];

export class Registry {
    /**
     * @param {{providers: object[]}} opts
     */
    constructor({providers}) {
        this._providers = providers;
        this._sources = new Map(); // sourceId → Source (data-model.md Source.*)
        this._descriptors = new Map(); // readingId → descriptor (with sourceId)
        this._owner = new Map(); // readingId → provider
        this._values = new Map(); // readingId → Reading
        this._lastRescan = new Map(); // provider → mono µs
        this._forceRescan = new Set();
        this._destroyed = false;
        this._pinned = [];
        this._background = [];
        this._collected = new Set(); // ids demanded in the last cycle
        this._hidden = new Set();
        this._aliases = {};
        this._menuOpen = false;
        this._generation = 0; // incremented once per completed cycle
        this._listeners = new Map();
        this._nextListener = 1;
        // a provider fed by a helper process gets its first value after the cycle that started it
        for (const p of providers)
            p.onFirstReading = () => this._emit('first-reading');
    }

    // ---- signals (no GObject: keeps this module testable with plain gjs) ----
    connect(signal, fn) {
        const id = this._nextListener++;
        this._listeners.set(id, {signal, fn});
        return id;
    }

    disconnect(id) {
        this._listeners.delete(id);
    }

    _emit(signal, ...args) {
        for (const {signal: s, fn} of [...this._listeners.values()]) {
            if (s !== signal)
                continue;
            try {
                fn(...args);
            } catch (e) {
                logError(e, 'resource-monitor: listener failed');
            }
        }
    }

    // ---- configuration ----
    setPinned(idList) {
        this._pinned = [...idList];
    }

    /** Ids collected even when nothing shows them (menu history, alerts, ping). */
    setBackground(idList) {
        this._background = [...idList];
    }

    setHidden(idList) {
        this._hidden = new Set(idList);
    }

    get hiddenIds() {
        return [...this._hidden];
    }

    setAliases(map) {
        this._aliases = {...map};
    }

    get generation() {
        return this._generation;
    }

    get menuOpen() {
        return this._menuOpen;
    }

    setMenuOpen(open) {
        this._menuOpen = open;
    }

    // ---- discovery ----
    async discoverAll(now = null, cancellable = null) {
        const before = this._signature();
        await Promise.all(this._providers.map(p => this._discover(p, now, cancellable)));
        if (!this._destroyed && this._signature() !== before)
            this._emit('sources-changed');
    }

    /** Cheap fingerprint of sources/states/readings to avoid needless UI rebuilds. */
    _signature() {
        return [...this._sources.values()]
            .map(s => `${s.id}:${s.label}:${s.state}:${s.readings.map(r => r.id).join(',')}`).sort().join('|');
    }

    async _discover(provider, now, cancellable) {
        let sources = [];
        try {
            sources = await provider.discover(cancellable) ?? [];
        } catch (e) {
            if (!this._destroyed)
                logError(e, 'resource-monitor: discover failed');
        }
        if (this._destroyed)
            return; // disable() happened while this discovery was in flight
        if (now)
            this._lastRescan.set(provider, now.mono);
        this._forceRescan.delete(provider);
        this._mergeSources(provider, sources);
    }

    _mergeSources(provider, sources) {
        const seen = new Set();
        for (const src of sources) {
            seen.add(src.id);
            const prev = this._sources.get(src.id);
            const source = {
                id: src.id,
                category: src.category ?? provider.category, // data-model.md Source.category
                label: src.label ?? src.id,
                state: src.state ?? 'active',
                stateReason: src.stateReason ?? null,
                meta: src.meta ?? {},
                readings: src.readings ?? [],
                provider,
            };
            if (prev?.provider && prev.provider !== provider)
                continue; // IDs are owned by the first provider that announced them
            this._sources.set(src.id, source);
            for (const d of source.readings) {
                // data-model.md Reading.sourceId: every reading points to its Source
                this._descriptors.set(d.id, {...d, sourceId: src.id, category: source.category});
                this._owner.set(d.id, provider);
            }
        }
        // Source.state transitions: active → gone (1 rescan of grace) → removed.
        // Sources the user lists (ping addresses) do not flicker: they leave at once.
        for (const [id, s] of [...this._sources]) {
            if (s.provider !== provider || seen.has(id))
                continue;
            if (s.state === 'gone' || provider.userDefined) {
                this._sources.delete(id);
                for (const d of s.readings) {
                    this._descriptors.delete(d.id);
                    this._owner.delete(d.id);
                    this._values.delete(d.id);
                }
            } else {
                s.state = 'gone';
            }
        }
    }

    // ---- demand ----
    /** Concrete reading IDs that must be collected this cycle (FR-024). */
    demand() {
        const out = new Set();
        for (const id of [...this._pinned, ...this._background])
            for (const c of this.resolve(id))
                out.add(c);
        if (this._menuOpen) {
            for (const [id, d] of this._descriptors) {
                const s = this._sources.get(d.sourceId);
                if (s && s.state !== 'gone' && !this._hidden.has(id))
                    out.add(id);
            }
        }
        return out;
    }

    /** Expand an aggregated ID to concrete IDs (contracts/metric-ids.md). */
    resolve(id) {
        if (id === ids.CPU_CORES_USAGE) {
            return [...this._descriptors.keys()]
                .filter(k => /^cpu\/core\d+\/usage$/.test(k))
                .sort(byNameNumeric);
        }
        if (id === ids.CPU_TEMP) {
            const r = this._resolveCpuTemp();
            return r ? [r] : [];
        }
        if (ids.netPairBase(id))
            return ids.netPairIds(id);
        const metric = ids.gpuPrimaryMetric(id);
        if (metric !== null) {
            const gpu = this._primaryGpu();
            return gpu ? [`${gpu.id}/${metric}`] : [];
        }
        return [id];
    }

    _resolveCpuTemp() {
        const temps = [...this._descriptors.values()].filter(d => d.kind === 'temperature');
        for (const cand of CPU_TEMP_CANDIDATES) {
            const hit = temps.find(d => {
                const s = this._sources.get(d.sourceId);
                return s?.meta?.chip === cand.chip && s.state !== 'gone' &&
                    (!cand.label || cand.label.test(d.rawLabel ?? ''));
            });
            if (hit)
                return hit.id;
        }
        return null;
    }

    _primaryGpu() {
        const gpus = [...this._sources.values()].filter(s => s.category === 'gpu' && s.state !== 'gone' &&
            s.state !== 'unsupported');
        return gpus.find(s => s.meta?.dedicated) ?? gpus[0] ?? null;
    }

    // ---- collection ----
    /** Whether a reading was asked for in the last cycle, i.e. its value is current. */
    collected(id) {
        return this.resolve(id).some(c => this._collected.has(c));
    }

    async cycle(now, cancellable = null) {
        const demand = this.demand();
        this._collected = demand;
        const byProvider = new Map();
        for (const id of demand) {
            const p = this._owner.get(id);
            if (!p)
                continue;
            if (!byProvider.has(p))
                byProvider.set(p, new Set());
            byProvider.get(p).add(id);
        }
        // Providers without demand get no timer, no rescan and no reads (constitution II);
        // idle() lets one that owns a helper process stop it.
        for (const p of this._providers) {
            if (!byProvider.has(p))
                p.idle?.();
        }
        const before = this._signature();
        await Promise.all([...byProvider].map(async ([p, wanted]) => {
            const last = this._lastRescan.get(p) ?? 0;
            const elapsed = now.mono - last;
            if (elapsed >= RESCAN_US || (this._forceRescan.has(p) && elapsed >= FAILURE_RESCAN_MIN_US)) {
                await this._discover(p, now, cancellable);
            }
            let readings = [];
            try {
                readings = await p.update(wanted, now, cancellable) ?? [];
            } catch (e) {
                if (!this._destroyed)
                    logError(e, 'resource-monitor: update failed');
            }
            if (this._destroyed)
                return;
            const got = new Set();
            for (const r of readings) {
                got.add(r.id);
                const desc = this._descriptors.get(r.id);
                if (!desc) {
                    // New device appeared between rescans: pick it up on the next one.
                    this._forceRescan.add(p);
                    this._owner.set(r.id, p);
                }
                this._values.set(r.id, {...desc, ...r});
            }
            for (const id of wanted) {
                const v = this._values.get(id);
                if (!got.has(id) || v?.available === false) {
                    const s = this._sources.get(this._descriptors.get(id)?.sourceId);
                    if (s?.state !== 'sleeping' && s?.state !== 'unsupported')
                        this._forceRescan.add(p);
                    if (!got.has(id) && v)
                        this._values.set(id, {...v, available: false});
                }
            }
        }));
        if (this._destroyed)
            return;
        this._generation++;
        if (this._signature() !== before)
            this._emit('sources-changed');
        this._emit('updated');
    }

    /** Forward the update interval to providers that pace an external tool. */
    setInterval(seconds) {
        for (const p of this._providers)
            p.setInterval?.(seconds);
    }

    configurePing(config) {
        for (const p of this._providers)
            p.configurePing?.(config);
    }

    resetBaselines() {
        for (const p of this._providers)
            p.resetBaselines?.();
    }

    // ---- queries ----
    describe(id) {
        return this._descriptors.get(id) ?? null;
    }

    /** First concrete reading for an ID (aggregated IDs are resolved). */
    getReading(id) {
        const [first] = this.resolve(id);
        return first ? this._readingFor(first) : null;
    }

    getReadings(id) {
        return this.resolve(id).map(c => this._readingFor(c)).filter(Boolean);
    }

    _readingFor(id) {
        const v = this._values.get(id);
        const d = this._descriptors.get(id);
        if (!v && !d)
            return null;
        const s = this._sources.get((v ?? d).sourceId);
        const r = {value: null, available: false, ...d, ...v};
        if (s && (s.state === 'gone' || s.state === 'unsupported'))
            r.available = false;
        return r;
    }

    getSource(id) {
        return this._sources.get(id) ?? null;
    }

    listSources() {
        return [...this._sources.values()].sort((a, b) =>
            CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
            byNameNumeric(a.label, b.label));
    }

    /** User-given name from `sensor-aliases`, or null. */
    aliasFor(id) {
        return this._aliases[id] || null;
    }

    getDisplayName(id) {
        const alias = this._aliases[id];
        if (alias)
            return alias;
        const pair = ids.netPairBase(id);
        if (pair)
            return this._sources.get(pair)?.label ?? id; // e.g. "All interfaces", "wlp0s20f3"

        const d = this._descriptors.get(this.resolve(id)[0] ?? id);
        return d?.label ?? d?.rawLabel ?? id;
    }

    destroy() {
        this._destroyed = true;
        for (const p of this._providers) {
            try {
                p.destroy?.();
            } catch (e) {
                logError(e, 'resource-monitor: provider destroy failed');
            }
        }
        this._listeners.clear();
        this._sources.clear();
        this._descriptors.clear();
        this._owner.clear();
        this._values.clear();
    }
}
