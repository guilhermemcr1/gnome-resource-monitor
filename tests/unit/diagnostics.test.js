import {createIoSpy, fixture} from '../helpers/ioSpy.js';
import {Registry} from '../../src/core/registry.js';
import {createProviders} from '../../src/providers/index.js';
import {diagnose, OK, WARN, MISSING, INFO} from '../../src/core/diagnostics.js';

async function run(name, findProgram) {
    const io = createIoSpy({root: fixture(name)});
    const registry = new Registry({providers: createProviders(io, {findProgram})});
    await registry.discoverAll({mono: 0, real: 0});
    const checks = await diagnose({registry, io, findProgram, now: {mono: 1e6, real: 1e6}});
    const by = title => checks.find(c => c.title === title);
    return {registry, checks, by, io};
}

describe('diagnostics', () => {
    it('laptop without nvidia-smi: NVIDIA flagged with a hint, the rest detected', async () => {
        const {registry, checks, by} = await run('laptop-intel-nvidia/t0', () => null);
        expect(by('Processor').status).toBe(OK);
        expect(by('CPU temperature').status).toBe(OK);
        expect(by('CPU temperature').detail).toContain('coretemp');
        expect(by('Battery').status).toBe(OK);
        expect(by('nvidia-smi').status).toBe(MISSING);
        expect(by('nvidia-smi').hint).toContain('nvidia');
        expect(checks.some(c => c.title.startsWith('NVIDIA') && c.status === MISSING)).toBe(true);
        expect(checks.every(c => ['sources', 'tools'].includes(c.group))).toBe(true);
        // the test read must not leave the registry in "menu open" state or change hidden readings
        expect(registry.menuOpen).toBe(false);
        expect(registry.hiddenIds.length).toBe(0);
        registry.destroy();
    });

    it('nvidia-smi present → OK with its path; never executed (only looked up)', async () => {
        let asked = 0;
        const {registry, by} = await run('laptop-intel-nvidia/t0', name => (asked++, name === 'nvidia-smi' ? '/usr/bin/nvidia-smi' : null));
        expect(by('nvidia-smi').status).toBe(OK);
        expect(by('nvidia-smi').detail).toContain('/usr/bin/nvidia-smi');
        expect(asked > 0).toBe(true);
        registry.destroy();
    });

    it('the test read starts no ping', async () => {
        const asked = [];
        const registry = new Registry({providers: [{
            category: 'ping', destroy() {},
            discover: async () => [{id: 'ping/a.test', label: 'a', readings: [{id: 'ping/a.test/last', kind: 'latency', unit: 'ms'}]}],
            update: async wanted => (asked.push(...wanted), []),
        }]});
        await registry.discoverAll({mono: 0, real: 0});
        await diagnose({registry, io: createIoSpy({root: fixture('headless-no-sensors')}), findProgram: () => null});
        expect(asked).toEqual([]);
        registry.destroy();
    });

    it('headless machine: no battery/GPU is information, missing CPU temperature is a warning', async () => {
        const {registry, by} = await run('headless-no-sensors', () => null);
        expect(by('Battery').status).toBe(INFO);
        expect(by('Graphics').status).toBe(INFO);
        expect(by('CPU temperature').status).toBe(WARN);
        expect(by('nvidia-smi').status).toBe(INFO);
        registry.destroy();
    });
});
