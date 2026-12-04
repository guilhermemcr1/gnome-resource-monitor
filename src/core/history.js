// Ring buffer for graph items, memory only (data-model.md History.readingId,
// History.capacity, History.samples: fixed capacity, null = gap, never interpolated).
export const DEFAULT_CAPACITY = 60;

export class History {
    constructor(readingId, capacity = DEFAULT_CAPACITY) {
        this.readingId = readingId;
        this.capacity = capacity;
        this.samples = [];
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
    }
}
