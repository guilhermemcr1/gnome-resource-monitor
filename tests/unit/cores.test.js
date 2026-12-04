import {splitPerCore} from '../../src/core/cores.js';

describe('per-core table', () => {
    it('pairs usage and frequency per core, numerically ordered; keeps the rest in order', () => {
        const ids = ['cpu/total/usage', 'cpu/core10/usage', 'cpu/core2/usage', 'cpu/total/frequency',
            'cpu/core2/frequency', 'cpu/core10/frequency', 'cpu/load/1', 'cpu/core3/frequency'];
        const {cores, rest} = splitPerCore(ids.map(id => ({id})));
        expect(rest.map(d => d.id)).toEqual(['cpu/total/usage', 'cpu/total/frequency', 'cpu/load/1']);
        expect(cores.map(c => c.index)).toEqual([2, 3, 10]);
        expect(cores[0].usage.id).toBe('cpu/core2/usage');
        expect(cores[0].frequency.id).toBe('cpu/core2/frequency');
        expect(cores[1].usage).toBeNull(); // frequency only (usage hidden or missing)
    });
});
