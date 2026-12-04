import {parsePidStat, pageSizeFrom, processCpuPercent, topN} from '../../src/providers/processes/parse.js';

// comm with spaces and parentheses; utime=14th field, stime=15th, rss=24th
const STAT = '1234 (Web (Content) 2) S 1 1234 1234 0 -1 4194560 100 0 0 0 250 50 0 0 20 0 30 0 100 999999 2048 18446744073709551615';

describe('processes parse', () => {
    it('parses comm with spaces/parens, ticks and rss pages', () => {
        expect(parsePidStat(STAT)).toEqual({pid: 1234, name: 'Web (Content) 2', ticks: 300, rssPages: 2048});
    });

    it('returns null for garbage / vanished process', () => {
        expect(parsePidStat(null)).toBeNull();
        expect(parsePidStat('nonsense')).toBeNull();
    });

    it('derives page size from VmRSS vs statm, rounded to a power of two', () => {
        expect(pageSizeFrom('VmRSS:\t   40960 kB\n', '30000 10240 2000 1 0 5000 0')).toBe(4096);
        expect(pageSizeFrom('VmRSS:\t  163840 kB\n', '30000 10239 2000 1 0 5000 0')).toBe(16384);
        expect(pageSizeFrom(null, null)).toBe(4096);
    });

    it('cpu% = Δticks / Δtotal × nCPU', () => {
        expect(processCpuPercent(100, 150, 1000, 1200, 4)).toBe(100);
        expect(processCpuPercent(null, 150, 1000, 1200, 4)).toBeNull();
        expect(processCpuPercent(100, 150, 1000, 1000, 4)).toBeNull();
    });

    it('top N sorted descending, nulls last', () => {
        const list = [{v: 1}, {v: null}, {v: 9}, {v: 5}];
        expect(topN(list, 'v', 2).map(x => x.v)).toEqual([9, 5]);
    });
});
