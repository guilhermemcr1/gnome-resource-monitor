import {formatReading, worstCaseText, formatBytes} from '../../src/core/format.js';

const P = {temperatureUnit: 'celsius', networkUnit: 'bytes', decimals: 1};
const r = (unit, value, extra = {}) => ({kind: extra.kind ?? 'usage', unit, value, available: true, ...extra});

describe('format', () => {
    it('percent with decimals', () => {
        expect(formatReading(r('%', 12.345), P)).toBe('12.3%');
        expect(formatReading(r('%', 12.345), {...P, decimals: 0})).toBe('12%');
        expect(formatReading(r('%', 7), {...P, decimals: 2})).toBe('7.00%');
    });

    it('null / unavailable → em dash', () => {
        expect(formatReading(r('%', null), P)).toBe('—');
        expect(formatReading(r('%', 10, {available: false}), P)).toBe('—');
        expect(formatReading(null, P)).toBe('—');
    });

    it('temperature celsius/fahrenheit', () => {
        expect(formatReading(r('°C', 45, {kind: 'temperature'}), P)).toBe('45.0°C');
        expect(formatReading(r('°C', 100, {kind: 'temperature'}), {...P, temperatureUnit: 'fahrenheit', decimals: 0})).toBe('212°F');
    });

    it('rates in bytes and bits', () => {
        expect(formatReading(r('B/s', 0, {kind: 'rate'}), P)).toBe('0 B/s');
        expect(formatReading(r('B/s', 1536, {kind: 'rate'}), P)).toBe('1.5 KB/s');
        expect(formatReading(r('B/s', 5 * 1024 * 1024, {kind: 'rate'}), P)).toBe('5.0 MB/s');
        expect(formatReading(r('B/s', 125000, {kind: 'rate'}), {...P, networkUnit: 'bits'})).toBe('1.0 Mb/s');
        expect(formatReading(r('B/s', 100, {kind: 'rate'}), {...P, networkUnit: 'bits'})).toBe('800 b/s');
    });

    it('bytes', () => {
        expect(formatBytes(16 * 1024 ** 3, 1)).toBe('16.0 GB');
        expect(formatReading(r('B', 512, {kind: 'bytes'}), P)).toBe('512 B');
    });

    it('frequency', () => {
        expect(formatReading(r('Hz', 2.4e9, {kind: 'frequency'}), P)).toBe('2.40 GHz');
        expect(formatReading(r('Hz', 800e6, {kind: 'frequency'}), P)).toBe('800 MHz');
    });

    it('fans', () => {
        expect(formatReading(r('RPM', 1200.4, {kind: 'fan_speed'}), P)).toBe('1200 RPM');
        expect(formatReading(r('RPM', 0, {kind: 'fan_speed'}), P)).toBe('stopped');
        expect(formatReading(r('%', 100, {kind: 'fan_duty', max: true}), {...P, decimals: 0})).toBe('100% (max)');
        expect(formatReading(r('', 1, {kind: 'fan_level', scaleMax: 3}), P)).toBe('level 1 of 3');
    });

    it('electrical', () => {
        expect(formatReading(r('V', 12.04, {kind: 'voltage'}), {...P, decimals: 2})).toBe('12.04 V');
        expect(formatReading(r('A', 1.5, {kind: 'current'}), P)).toBe('1.5 A');
        expect(formatReading(r('W', 15.25, {kind: 'power'}), P)).toBe('15.3 W');
    });

    it('duration, load, count, state, text', () => {
        expect(formatReading(r('s', 2 * 3600 + 5 * 60 + 30, {kind: 'duration'}), P)).toBe('2:05');
        expect(formatReading(r('', 1.234, {kind: 'load'}), P)).toBe('1.23');
        expect(formatReading(r('', 312, {kind: 'count'}), P)).toBe('312');
        expect(formatReading(r('', 'Discharging', {kind: 'state'}), P)).toBe('Discharging');
        expect(formatReading(r('', 'hello', {kind: 'text'}), P)).toBe('hello');
    });

    it('worst case strings are at least as long as typical values', () => {
        expect(worstCaseText({kind: 'usage', unit: '%'}, P)).toBe('100.0%');
        expect(worstCaseText({kind: 'rate', unit: 'B/s'}, P).length).toBeGreaterThan('1.5 KB/s'.length - 1);
        expect(worstCaseText({kind: 'temperature', unit: '°C'}, {...P, decimals: 0})).toBe('100°C');
    });
});

describe('compact format (top bar)', () => {
    const C = {...P, compact: true};
    it('whole numbers for percentages and temperatures', () => {
        expect(formatReading(r('%', 12.6), C)).toBe('13%');
        expect(formatReading(r('°C', 43.4, {kind: 'temperature'}), C)).toBe('43°C');
    });

    it('rates have at most three digits', () => {
        const rate = v => formatReading(r('B/s', v, {kind: 'rate'}), C);
        expect(rate(11.6 * 1024)).toBe('12 KB/s');
        expect(rate(1.44 * 1024 ** 2)).toBe('1.4 MB/s');
        expect(rate(1010 * 1024)).toBe('1.0 MB/s');
        expect(worstCaseText({kind: 'rate', unit: 'B/s'}, C)).toBe('999 MB/s');
    });

    it('ping in milliseconds', () => {
        const ping = v => formatReading({kind: 'latency', unit: 'ms', value: v, available: true}, P);
        expect([2.71, 9.97, 41.4, null].map(ping)).toEqual(['2.7 ms', '10 ms', '41 ms', '—']);
    });
});
