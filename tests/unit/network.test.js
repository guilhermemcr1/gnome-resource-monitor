import {parseNetDev, rate} from '../../src/providers/network/parse.js';

const DEV = `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo:    1000      10    0    0    0     0          0         0     2000      10    0    0    0     0       0          0
wlp0s20f3: 123456789 100 0 0 0 0 0 0 987654 50 0 0 0 0 0 0
  eth0:  500000    400    0    0    0     0          0         0   100000     300    0    0    0     0       0          0
`;

describe('network parse', () => {
    it('parses interfaces with and without spaces after the colon', () => {
        const d = parseNetDev(DEV);
        expect(d.map(i => i.iface)).toEqual(['lo', 'wlp0s20f3', 'eth0']);
        expect(d[1]).toEqual({iface: 'wlp0s20f3', rx: 123456789, tx: 987654});
    });

    it('rate = delta / seconds', () => {
        expect(rate(1000, 3000, 2e6)).toBe(1000);
    });

    it('negative delta (counter reset) or zero time → null', () => {
        expect(rate(5000, 100, 2e6)).toBeNull();
        expect(rate(100, 200, 0)).toBeNull();
        expect(rate(null, 200, 1e6)).toBeNull();
    });

    it('empty input', () => {
        expect(parseNetDev(null)).toEqual([]);
    });
});
