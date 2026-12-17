import {buildSummary} from '../../src/core/summary.js';

describe('summary', () => {
    it('lists only what exists, with the state of each ping', () => {
        const values = {
            'cpu/total/usage': {unit: '%', value: 12}, 'memory/ram/percent': {unit: '%', value: 50},
            'memory/ram/used': {unit: 'B', value: 1024 ** 3}, 'memory/ram/total': {unit: 'B', value: 2 * 1024 ** 3},
            'ping/a/last': {kind: 'latency', unit: 'ms', value: null, failed: true}, 'ping/a/loss': {unit: '%', value: 100},
        };
        const registry = {
            getReading: id => (values[id] ? {available: true, ...values[id]} : null),
            listSources: () => [{id: 'ping/a', category: 'ping', label: 'Casa'}],
        };
        expect(buildSummary(registry, {decimals: 0}))
            .toBe('CPU: 12%\nRAM: 50% · 1 GB / 2 GB\nPing Casa: no answer · loss 100%');
    });
});
