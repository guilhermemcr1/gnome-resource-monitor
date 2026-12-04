import {parseBattery, smooth} from '../../src/providers/battery/parse.js';

describe('battery parse', () => {
    it('energy_* + power_now scheme, discharging', () => {
        const b = parseBattery({status: 'Discharging', capacity: '50', energy_now: '25000000', energy_full: '50000000',
            energy_full_design: '60000000', power_now: '10000000', voltage_now: '11500000', cycle_count: '120'});
        expect(b.percent).toBe(50);
        expect(b.power).toBe(10);
        expect(b.voltage).toBe(11.5);
        expect(b.health).toBeCloseTo(83.33);
        expect(b.cycles).toBe(120);
        expect(b.time).toBe(2.5 * 3600);
    });

    it('charge_* + current_now × voltage_now scheme, charging', () => {
        const b = parseBattery({status: 'Charging', charge_now: '1000000', charge_full: '3000000',
            charge_full_design: '3600000', current_now: '2000000', voltage_now: '12000000'});
        expect(b.power).toBe(24);
        expect(b.time).toBe(3600);
        expect(b.percent).toBeCloseTo(33.33);
        expect(b.health).toBeCloseTo(83.33);
    });

    it('full / zero rate → no time; cycle_count 0 → null', () => {
        const b = parseBattery({status: 'Full', capacity: '100', charge_now: '3015000', charge_full: '3015000',
            charge_full_design: '3600000', current_now: '0', voltage_now: '17407000', cycle_count: '0'});
        expect(b.time).toBeNull();
        expect(b.power).toBe(0);
        expect(b.cycles).toBeNull();
        expect(b.state).toBe('Full');
    });

    it('moving average of 5 samples ignoring nulls', () => {
        const buf = [];
        expect(smooth(buf, 100)).toBe(100);
        smooth(buf, 200);
        smooth(buf, null);
        expect(smooth(buf, 300)).toBe(200);
        for (let i = 0; i < 10; i++)
            smooth(buf, 10);
        expect(smooth(buf, 10)).toBe(10);
        expect(buf.length).toBe(5);
    });
});
