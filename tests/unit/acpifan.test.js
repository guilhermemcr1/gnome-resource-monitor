import {parseAcpiFan} from '../../src/providers/acpifan/parse.js';

describe('acpi fan parse', () => {
    it('level from cur/max state', () => {
        expect(parseAcpiFan({type: 'Fan\n', cur: '1\n', max: '3\n', rpm: null})).toEqual({level: 1, max: 3, rpm: null});
    });

    it('rpm when fan_speed_rpm exists', () => {
        expect(parseAcpiFan({type: 'Fan', cur: '0', max: '1', rpm: '2100'}).rpm).toBe(2100);
    });

    it('non-fan cooling devices and garbage are ignored', () => {
        expect(parseAcpiFan({type: 'Processor', cur: '0', max: '3'})).toBeNull();
        expect(parseAcpiFan({type: 'Fan', cur: 'x', max: '1'})).toBeNull();
    });
});
