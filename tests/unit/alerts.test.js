import {AlertTracker, alertIds, alertText} from '../../src/core/alerts.js';

const limits = {cpu: {medium: 60, high: 90}};
const S = 1e6;
const at = (tracker, seconds, value) => tracker.update(
    [{id: 'cpu/total/usage', reading: {id: 'cpu/total/usage', kind: 'usage', unit: '%', value, available: true}}],
    {limits, durationUs: 30 * S, nowUs: seconds * S}).length;

describe('alerts', () => {
    it('fires once, only after the whole duration at the high level', () => {
        const t = new AlertTracker();
        expect([0, 10, 29, 30, 40].map(s => at(t, s, 95))).toEqual([0, 0, 0, 1, 0]);
    });

    it('a dip below the limit restarts the count', () => {
        const t = new AlertTracker();
        at(t, 0, 95);
        at(t, 20, 80);
        expect(at(t, 31, 95)).toBe(0);
        expect(at(t, 61, 95)).toBe(1);
    });

    it('fires again only after a real drop and the 5 minute pause', () => {
        const t = new AlertTracker();
        at(t, 0, 95);
        expect(at(t, 30, 95)).toBe(1);
        at(t, 40, 88); // less than 5% below the limit: still the same alert
        at(t, 50, 95);
        expect(at(t, 400, 95)).toBe(0);
        at(t, 410, 50);
        at(t, 420, 95);
        expect(at(t, 450, 95)).toBe(1);
        at(t, 460, 50);
        at(t, 470, 95);
        expect(at(t, 500, 95)).toBe(0); // dropped, but too soon after the last one
    });

    it('after a locked screen the same alert is not repeated, and a new one waits its whole duration', () => {
        const t = new AlertTracker();
        at(t, 0, 95);
        expect(at(t, 30, 95)).toBe(1);
        t.resume();
        expect([400, 431, 500].map(s => at(t, s, 95))).toEqual([0, 0, 0]);
        const other = new AlertTracker();
        at(other, 0, 95);
        other.resume();
        expect([600, 630].map(s => at(other, s, 95))).toEqual([0, 1]);
    });

    it('watches every file system and address of the enabled groups', () => {
        const registry = {listSources: () => [{id: 'fs/_', category: 'disk'}, {id: 'disk/sda', category: 'disk'},
            {id: 'ping/1.1.1.1', category: 'ping'}]};
        expect(alertIds(registry, ['cpu', 'disk', 'ping'])).toEqual(['cpu/total/usage', 'fs/_/percent', 'ping/1.1.1.1/last']);
        expect(alertIds(registry, [])).toEqual([]);
    });

    it('names the address that stopped answering', () => {
        const registry = {getSource: () => ({label: 'Router $&'}), describe: () => null};
        const reading = {kind: 'latency', unit: 'ms', value: null, failed: true};
        expect(alertText(registry, {id: 'ping/1.1.1.1/last', reading}, {}))
            .toEqual({title: 'No answer to ping', body: 'Router $& is not answering.'});
    });
});
