// Ring buffer for graph items, memory only (data-model.md History.readingId,
// History.capacity, History.samples: fixed capacity, null = gap, NaN = failed (a ping without
// an answer); neither is ever interpolated). A reading with a `sequence` (a ping) gets one sample
// per new value of it instead of one per cycle.
export const DEFAULT_CAPACITY = 60;

export class History {
    constructor(readingId, capacity = DEFAULT_CAPACITY) {
        this.readingId = readingId;
        this.capacity = capacity;
        this.samples = [];
        this.sequence = undefined; // of the last sample, for readings that have one
    }

    resize(capacity) {
        this.capacity = capacity;
        if (this.samples.length > capacity)
            this.samples.splice(0, this.samples.length - capacity);
    }

    push(value) {
        this.samples.push(value === undefined ? null : value);
        if (this.samples.length > this.capacity)
            this.samples.splice(0, this.samples.length - this.capacity);
    }

    max() {
        let m = 0;
        for (const v of this.samples)
            if (v !== null && v > m)
                m = v;
        return m;
    }

    clear() {
        this.samples = [];
        this.sequence = undefined;
    }
}

function sampleOf(reading) {
    if (!reading || reading.available === false)
        return null;
    if (reading.failed)
        return NaN;
    return Number.isFinite(reading.value) ? reading.value : null;
}

/**
 * Histories shared by the top bar and the menu, one sample per registry cycle.
 * A reading that was not collected in a cycle (nobody needed it) leaves a gap, so an
 * old value is never drawn as if it were current.
 */
export class HistoryStore {
    /** @param {{getReading: (id: string) => object|null, collected: (id: string) => boolean,
     *   resolve: (id: string) => string[]}} registry */
    constructor(registry, capacity = DEFAULT_CAPACITY) {
        this._registry = registry;
        this._capacity = capacity;
        this._histories = new Map();
    }

    /** History of a reading; recording starts the first time it is asked for. */
    get(id) {
        if (!this._histories.has(id))
            this._histories.set(id, new History(id, this._capacity));
        return this._histories.get(id);
    }

    /** Start recording now, so a graph shown later already has its past. */
    track(ids) {
        for (const id of ids) {
            const concrete = this._registry.resolve(id); // empty before the first discovery
            // "per core" and "upload + download" ids stand for several graphs
            for (const one of concrete.length === 1 ? [id] : concrete)
                this.get(one);
        }
    }

    /** Capacity of some histories, e.g. a ping sampled at its own pace. */
    setCapacity(ids, capacity) {
        for (const id of ids)
            this.get(id).resize(capacity);
    }

    record() {
        for (const [id, history] of this._histories) {
            const r = this._registry.collected(id) ? this._registry.getReading(id) : null;
            if (r?.sequence !== undefined) {
                if (r.sequence !== history.sequence)
                    history.push(sampleOf(r));
                history.sequence = r.sequence;
                continue;
            }
            history.push(sampleOf(r));
        }
    }

    clear() {
        for (const history of this._histories.values())
            history.clear();
    }

    destroy() {
        this._histories.clear();
        this._registry = null;
    }
}
