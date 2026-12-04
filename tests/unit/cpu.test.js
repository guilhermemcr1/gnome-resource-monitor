import GLib from 'gi://GLib';
import {parseProcStat, cpuTimes, usagePercent} from '../../src/providers/cpu/parse.js';

const STAT0 = `cpu  100 0 100 800 0 0 0 0 0 0
cpu0 50 0 50 400 0 0 0 0 0 0
cpu1 50 0 50 400 0 0 0 0 0 0
intr 1 2 3
`;
const STAT1 = `cpu  150 0 150 850 50 0 0 0 0 0
cpu0 100 0 100 400 0 0 0 0 0 0
cpu1 50 0 50 450 50 0 0 0 0 0
`;

describe('cpu parse', () => {
    it('parses total and every core', () => {
        const s = parseProcStat(STAT0);
        expect(s.total.length).toBe(10);
        expect(s.cores.map(c => c.index)).toEqual([0, 1]);
    });

    it('idle includes iowait; total excludes guest fields', () => {
        expect(cpuTimes([1, 2, 3, 4, 5, 6, 7, 8, 100, 100])).toEqual({idle: 9, total: 36});
    });

    it('computes usage from deltas', () => {
        const a = parseProcStat(STAT0), b = parseProcStat(STAT1);
        // total: 1000→1200 (dt 200), idle+iowait 800→900 (di 100) → 50%
        expect(usagePercent(cpuTimes(a.total), cpuTimes(b.total))).toBeCloseTo(50);
        expect(usagePercent(cpuTimes(a.cores[0].fields), cpuTimes(b.cores[0].fields))).toBe(100);
        expect(usagePercent(cpuTimes(a.cores[1].fields), cpuTimes(b.cores[1].fields))).toBe(0);
    });

    it('first sample and counter decrease give null', () => {
        const a = cpuTimes(parseProcStat(STAT0).total);
        expect(usagePercent(null, a)).toBeNull();
        expect(usagePercent(cpuTimes(parseProcStat(STAT1).total), a)).toBeNull();
    });

    it('handles garbage', () => {
        expect(parseProcStat('').cores).toEqual([]);
        expect(parseProcStat(null).total).toBeNull();
    });

    it('parses the captured laptop fixture', () => {
        const text = GLib.file_get_contents(`${FIXTURES}/laptop-intel-nvidia/t0/proc/stat`)[1];
        const s = parseProcStat(new TextDecoder().decode(text));
        expect(s.cores.length).toBeGreaterThan(1);
    });
});
