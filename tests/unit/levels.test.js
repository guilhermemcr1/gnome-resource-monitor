import {levelOf, levelGroup, graphColor, parseColor, DEFAULT_GRAPH_COLORS} from '../../src/core/levels.js';

const limits = {cpu: {medium: 60, high: 85}, temperature: {medium: 70, high: 85}, ping: {medium: 80, high: 200}};
const cpu = (value, extra = {}) => ({id: 'cpu/total/usage', kind: 'usage', unit: '%', value, available: true, ...extra});

describe('levels', () => {
    it('changes exactly at the limits', () => {
        expect([0, 59.9, 60, 84.9, 85, 100].map(v => levelOf(cpu(v), limits)))
            .toEqual(['normal', 'normal', 'medium', 'medium', 'high', 'high']);
    });

    it('has no level without a value, and a failed ping is high', () => {
        expect(levelOf(null, limits)).toBeNull();
        expect(levelOf(cpu(null), limits)).toBeNull();
        expect(levelOf(cpu(99, {available: false}), limits)).toBeNull();
        expect(levelOf({id: 'ping/x/last', kind: 'latency', unit: 'ms', value: null, failed: true}, limits)).toBe('high');
    });

    it('groups readings; battery charge and fan duty have no level', () => {
        const group = (id, unit, kind) => levelGroup({id, unit, kind});
        expect(group('cpu/core3/usage', '%', 'usage')).toBe('cpu');
        expect(group('memory/swap/percent', '%', 'percent')).toBe('memory');
        expect(group('gpu/0000:01:00.0/usage', '%', 'usage')).toBe('gpu');
        expect(group('fs/_/percent', '%', 'percent')).toBe('disk');
        expect(group('hwmon/nvme/temp1/temperature', '°C', 'temperature')).toBe('temperature');
        expect(group('battery/BAT1/percent', '%', 'percent')).toBeNull();
        expect(group('gpu/0000:01:00.0/fan', '%', 'fan_duty')).toBeNull();
        expect(group('net/total/rx', 'B/s', 'rate')).toBeNull();
    });

    it('graphs keep their own color until the medium level', () => {
        const prefs = {levelColors: true, limits, colors: {normal: '#000001', medium: '#000002', high: '#000003'},
            graphColors: DEFAULT_GRAPH_COLORS};
        expect(graphColor(cpu(10), 'cpu', prefs)).toBe(DEFAULT_GRAPH_COLORS.cpu);
        expect(graphColor(cpu(70), 'cpu', prefs)).toBe('#000002');
        expect(graphColor(cpu(99), 'cpu', prefs)).toBe('#000003');
        expect(graphColor(cpu(99), 'cpu', {...prefs, levelColors: false})).toBe(DEFAULT_GRAPH_COLORS.cpu);
    });

    it('parses only #rrggbb', () => {
        expect(parseColor('#ff0000')).toEqual([1, 0, 0]);
        expect(parseColor('red; width: 900px')).toEqual([1, 1, 1]);
    });
});
