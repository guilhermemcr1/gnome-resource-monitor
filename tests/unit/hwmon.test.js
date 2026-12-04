import {parseAttrName, groupSensors, convert, chipLabel, defaultLabel} from '../../src/providers/hwmon/parse.js';

describe('hwmon parse', () => {
    it('parses attribute names', () => {
        expect(parseAttrName('temp1_input')).toEqual({type: 'temp', index: 1, suffix: 'input'});
        expect(parseAttrName('temp12_label')).toEqual({type: 'temp', index: 12, suffix: 'label'});
        expect(parseAttrName('pwm2')).toEqual({type: 'pwm', index: 2, suffix: ''});
        expect(parseAttrName('pwm2_enable')).toEqual({type: 'pwm', index: 2, suffix: 'enable'});
        expect(parseAttrName('name')).toBeNull();
        expect(parseAttrName('uevent')).toBeNull();
    });

    it('groups only sensors that have a value file', () => {
        const g = groupSensors(['name', 'temp1_input', 'temp1_label', 'temp1_crit', 'temp2_label', 'temp3_input']);
        expect(g.map(s => s.key)).toEqual(['temp1', 'temp3']);
        expect(g[0].suffixes.has('crit')).toBe(true);
    });

    it('converts temperature millidegrees', () => {
        expect(convert('temp', '45500\n')).toBe(45.5);
        expect(convert('temp', 'garbage')).toBeNull();
        expect(convert('temp', null)).toBeNull();
    });

    it('friendly chip labels', () => {
        expect(chipLabel('coretemp')).toContain('CPU');
        expect(chipLabel('nvme')).toContain('NVMe');
        expect(chipLabel('weird_chip')).toBe('weird_chip');
    });
});

describe('hwmon parse (US4: fans, pwm, electrical)', () => {
    it('converts every sensor type', () => {
        expect(convert('fan', '1180')).toBe(1180);
        expect(convert('pwm', '255')).toBe(100);
        expect(convert('pwm', '128')).toBe(50);
        expect(convert('pwm', '0')).toBe(0);
        expect(convert('in', '12096')).toBeCloseTo(12.096, 0.0001);
        expect(convert('curr', '1500')).toBe(1.5);
        expect(convert('power', '65250000')).toBeCloseTo(65.25, 0.0001);
    });

    it('bare pwmN is the value file; power accepts _average', () => {
        const g = groupSensors(['pwm1', 'pwm1_enable', 'power1_average', 'fan1_input', 'in0_input', 'curr1_input']);
        expect(g.find(s => s.key === 'pwm1').valueSuffix).toBe('');
        expect(g.find(s => s.key === 'power1').valueSuffix).toBe('average');
    });

    it('orders fanN next to pwmN (grouping only)', () => {
        const g = groupSensors(['pwm2', 'fan1_input', 'pwm1', 'fan2_input', 'temp1_input', 'in0_input']);
        expect(g.map(s => s.key)).toEqual(['temp1', 'fan1', 'pwm1', 'fan2', 'pwm2', 'in0']);
    });

    it('friendly default labels', () => {
        expect(defaultLabel('fan', 2)).toBe('Fan 2');
        expect(defaultLabel('pwm', 2)).toBe('Fan 2 duty');
        expect(defaultLabel('in', 0)).toBe('in0');
    });
});
