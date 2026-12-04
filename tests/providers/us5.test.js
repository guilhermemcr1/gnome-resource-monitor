import GLib from 'gi://GLib';
import {createIoSpy, fixture} from '../helpers/ioSpy.js';
import {AmdGpuProvider} from '../../src/providers/gpu-amd/provider.js';
import {IntelGpuProvider} from '../../src/providers/gpu-intel/provider.js';
import {NvidiaGpuProvider} from '../../src/providers/gpu-nvidia/provider.js';

const AMD = fixture('amd-dgpu');
const LAPTOP0 = fixture('laptop-intel-nvidia/t0');
const LAPTOP1 = fixture('laptop-intel-nvidia/t1');
const SUSPENDED = fixture('laptop-intel-nvidia-dgpu-suspended');
const FAKE_SMI = `${GLib.path_get_dirname(FIXTURES)}/helpers/fake-nvidia-smi`;
const now = s => ({mono: s * 1e6, real: s * 1e6});
const byId = l => Object.fromEntries(l.map(r => [r.id, r]));
const sleep = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    r();
    return GLib.SOURCE_REMOVE;
}));
const pgrepCount = () => {
    const [, out] = GLib.spawn_command_line_sync("pgrep -fc '^bash [^ ]*fake-nvidia-smi'");
    return parseInt(new TextDecoder().decode(out), 10) || 0;
};

describe('US5 providers', () => {
    it('amd: sysfs usage, vram, temperature, frequency, power, fan', async () => {
        const p = new AmdGpuProvider({io: createIoSpy({root: AMD})});
        const [src] = await p.discover();
        expect(src.id).toBe('gpu/0000:03:00.0');
        expect(src.meta.dedicated).toBe(true);
        const r = byId(await p.update(new Set(src.readings.map(x => x.id)), now(0)));
        const G = 'gpu/0000:03:00.0';
        expect(r[`${G}/usage`].value).toBe(37);
        expect(r[`${G}/vram_used`].value).toBe(2147483648);
        expect(r[`${G}/temperature`].value).toBe(61);
        expect(r[`${G}/frequency`].value).toBe(2.1e9);
        expect(r[`${G}/power`].value).toBe(95);
        expect(r[`${G}/fan`].value).toBe(1450);
    });

    it('intel i915: approximate usage from rc6 residency + frequency, integrated', async () => {
        const p = new IntelGpuProvider({io: createIoSpy({root: LAPTOP0})});
        const [src] = await p.discover();
        expect(src.id).toBe('gpu/0000:00:02.0');
        expect(src.meta.dedicated).toBe(false);
        expect(src.readings.find(x => x.id.endsWith('/usage')).label).toContain('approx');
        const want = new Set([`${src.id}/usage`, `${src.id}/frequency`]);
        const r0 = byId(await p.update(want, now(0)));
        expect(r0[`${src.id}/usage`].value).toBeNull();
        p._io = createIoSpy({root: LAPTOP1});
        const r1 = byId(await p.update(want, now(2)));
        const u = r1[`${src.id}/usage`].value;
        expect(u >= 0 && u <= 100).toBe(true);
    });

    it('P5: suspended dGPU → only runtime_status is read, state sleeping, no nvidia-smi', async () => {
        const io = createIoSpy({root: SUSPENDED});
        const p = new NvidiaGpuProvider({io, findProgram: () => FAKE_SMI});
        const [src] = await p.discover();
        io.reset();
        const rs = await p.update(new Set([`${src.id}/usage`]), now(0));
        expect(io.paths.every(x => x.endsWith('/power/runtime_status'))).toBe(true);
        expect(rs[0].sourceState).toBe('sleeping');
        expect(rs[0].available).toBe(false);
        expect(p.running).toBe(false);
        p.destroy();
    });

    it('P4: without nvidia-smi the GPU is unsupported with a reason', async () => {
        const p = new NvidiaGpuProvider({io: createIoSpy({root: LAPTOP0}), findProgram: () => null});
        const [src] = await p.discover();
        expect(src.state).toBe('unsupported');
        expect(src.stateReason).toContain('nvidia-smi');
    });

    it('P4: one long-running process; destroy terminates it (idempotent)', async () => {
        const p = new NvidiaGpuProvider({io: createIoSpy({root: LAPTOP0}), findProgram: () => FAKE_SMI});
        p.setInterval(1);
        const [src] = await p.discover();
        const want = new Set([`${src.id}/usage`, `${src.id}/fan`, `${src.id}/vram_total`]);
        try {
            await exerciseNvidia(p, src, want);
        } finally {
            p.destroy();
        }
        p.destroy(); // idempotent
        await sleep(300);
        expect(pgrepCount()).toBe(0);
    });
});

/** Start, read, stop on idle and restart on demand (contract P4). */
async function exerciseNvidia(p, src, want) {
    await p.update(want, now(0));
    await p.update(want, now(1));
    await sleep(300);
    expect(pgrepCount()).toBe(1);
    const r = byId(await p.update(want, now(2)));
    expect(r[`${src.id}/usage`].value).toBe(35);
    expect(r[`${src.id}/fan`].available).toBe(false);
    expect(r[`${src.id}/vram_total`].value).toBe(4096 * 1048576);
    p.idle();
    expect(p.running).toBe(false);
    await p.update(want, now(3));
    expect(p.running).toBe(true);
}

describe('US5 sleeping dGPU keeps its readings', () => {
    it('intel/amd: suspended at rescan → same readings, state sleeping', async () => {
        const io = createIoSpy({root: AMD});
        const p = new AmdGpuProvider({io});
        const [awake] = await p.discover();
        const susp = createIoSpy({root: AMD, overrides: {'/sys/class/drm/card1/device/power/runtime_status': 'suspended\n'}});
        p._io = susp;
        const [asleep] = await p.discover();
        expect(asleep.state).toBe('sleeping');
        expect(asleep.readings.map(r => r.id)).toEqual(awake.readings.map(r => r.id));
    });

    it('registry: provider without demand gets idle()', async () => {
        const {Registry} = await import('../../src/core/registry.js');
        let idled = 0;
        const fake = {category: 'gpu', discover: async () => [], update: async () => [], idle: () => idled++};
        const reg = new Registry({providers: [fake]});
        await reg.discoverAll({mono: 0, real: 0});
        await reg.cycle({mono: 1e6, real: 1e6});
        expect(idled).toBe(1);
        reg.destroy();
    });
});

describe('US5 hwmon on a suspended dGPU (FR-027)', () => {
    it('chip on a suspended PCI device: only runtime_status read, readings kept as sleeping', async () => {
        const {HwmonProvider} = await import('../../src/providers/hwmon/provider.js');
        const RS = '/sys/class/hwmon/hwmon5/device/power/runtime_status';
        const io = createIoSpy({root: AMD});
        const p = new HwmonProvider({io});
        const awake = (await p.discover()).find(s => s.meta.chip === 'amdgpu');
        expect(awake.id).toBe('hwmon/amdgpu-0000:03:00.0');
        const susp = createIoSpy({root: AMD, overrides: {[RS]: 'suspended\n'}});
        p._io = susp;
        const asleep = (await p.discover()).find(s => s.meta.chip === 'amdgpu');
        expect(asleep.state).toBe('sleeping');
        expect(asleep.readings.length).toBe(awake.readings.length);
        susp.reset();
        const rs = await p.update(new Set(awake.readings.map(r => r.id)), now(0));
        expect(susp.paths).toEqual([RS]);
        expect(rs.every(r => r.sourceState === 'sleeping' && !r.available)).toBe(true);
    });
});
