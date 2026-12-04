import {History} from '../../src/core/history.js';

describe('history', () => {
    it('has a fixed capacity of 60 by default and drops the oldest', () => {
        const h = new History('cpu/total/usage');
        expect(h.capacity).toBe(60);
        for (let i = 0; i < 65; i++)
            h.push(i);
        expect(h.samples.length).toBe(60);
        expect(h.samples[0]).toBe(5);
        expect(h.samples[59]).toBe(64);
    });

    it('keeps null gaps (no interpolation)', () => {
        const h = new History('x/y', 3);
        h.push(1);
        h.push(null);
        h.push(3);
        expect(h.samples).toEqual([1, null, 3]);
    });

    it('max ignores nulls; clear empties', () => {
        const h = new History('x/y', 5);
        h.push(2);
        h.push(null);
        h.push(7);
        expect(h.max()).toBe(7);
        h.clear();
        expect(h.samples).toEqual([]);
        expect(h.max()).toBe(0);
    });

    it('remembers its reading id', () => {
        expect(new History('net/total/rx').readingId).toBe('net/total/rx');
    });
});
