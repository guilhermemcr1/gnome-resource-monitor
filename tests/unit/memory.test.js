import {parseMeminfo, memoryUsage} from '../../src/providers/memory/parse.js';

const MEM = `MemTotal:       16000000 kB
MemFree:         2000000 kB
MemAvailable:    6000000 kB
SwapTotal:       8000000 kB
SwapFree:        6000000 kB
`;

describe('memory parse', () => {
    it('parses kB fields into bytes', () => {
        const m = parseMeminfo(MEM);
        expect(m.MemTotal).toBe(16000000 * 1024);
        expect(m.SwapFree).toBe(6000000 * 1024);
    });

    it('used = total − available; swap = total − free', () => {
        const u = memoryUsage(parseMeminfo(MEM));
        expect(u.ram.used).toBe(10000000 * 1024);
        expect(u.ram.percent).toBeCloseTo(62.5);
        expect(u.swap.used).toBe(2000000 * 1024);
        expect(u.swap.percent).toBeCloseTo(25);
    });

    it('no swap → swap null', () => {
        const u = memoryUsage(parseMeminfo('MemTotal: 100 kB\nMemAvailable: 50 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n'));
        expect(u.swap).toBeNull();
        expect(u.ram.percent).toBe(50);
    });

    it('missing MemAvailable → null', () => {
        expect(memoryUsage(parseMeminfo('MemTotal: 100 kB\n')).ram).toBeNull();
        expect(memoryUsage(parseMeminfo(null)).ram).toBeNull();
    });
});
