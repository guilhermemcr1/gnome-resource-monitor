import {createIoSpy, fixture} from '../helpers/ioSpy.js';
import {CpuProvider} from '../../src/providers/cpu/provider.js';
import {MemoryProvider} from '../../src/providers/memory/provider.js';
import {NetworkProvider} from '../../src/providers/network/provider.js';
import {HwmonProvider} from '../../src/providers/hwmon/provider.js';

const LAPTOP0 = fixture('laptop-intel-nvidia/t0');
const LAPTOP1 = fixture('laptop-intel-nvidia/t1');
const HEADLESS = fixture('headless-no-sensors');
const now = s => ({mono: s * 1e6, real: s * 1e6});
const allIds = sources => sources.flatMap(s => s.readings.map(r => r.id));

describe('US1 providers', () => {
    it('cpu: discovers total + cores and computes usage across two snapshots', async () => {
        const p = new CpuProvider({io: createIoSpy({root: LAPTOP0})});
        const sources = await p.discover();
        const ids = allIds(sources);
        expect(ids).toContain('cpu/total/usage');
        expect(ids).toContain('cpu/core0/usage');
        const want = new Set(['cpu/total/usage', 'cpu/core0/usage']);
        const r0 = await p.update(want, now(0));
        expect(r0.find(r => r.id === 'cpu/total/usage').value).toBeNull();
        p._io = createIoSpy({root: LAPTOP1});
        const r1 = await p.update(want, now(2));
        const total = r1.find(r => r.id === 'cpu/total/usage').value;
        expect(total >= 0 && total <= 100).toBe(true);
    });

    it('memory: ram percent; headless has no swap source', async () => {
        const p = new MemoryProvider({io: createIoSpy({root: HEADLESS})});
        const sources = await p.discover();
        expect(sources.map(s => s.id)).toEqual(['memory/ram']);
        const [r] = await p.update(new Set(['memory/ram/percent']), now(0));
        expect(r.value).toBe(50);
    });

    it('network: physical-only total, lo excluded', async () => {
        const p = new NetworkProvider({io: createIoSpy({root: HEADLESS})});
        const sources = await p.discover();
        expect(sources.map(s => s.id).sort()).toEqual(['net/eth0', 'net/lo', 'net/total']);
        expect(sources.find(s => s.id === 'net/lo').meta.physical).toBe(false);
        const first = await p.update(new Set(['net/total/rx']), now(0));
        expect(first.find(r => r.id === 'net/total/rx').value).toBeNull();
    });

    it('network: rates between laptop snapshots are non-negative', async () => {
        const p = new NetworkProvider({io: createIoSpy({root: LAPTOP0})});
        await p.discover();
        const want = new Set(['net/total/rx', 'net/total/tx']);
        await p.update(want, now(0));
        p._io = createIoSpy({root: LAPTOP1});
        const rs = await p.update(want, now(2));
        for (const r of rs)
            expect(r.value >= 0).toBe(true);
    });

    it('hwmon: laptop temperatures with stable ids and coretemp meta', async () => {
        const p = new HwmonProvider({io: createIoSpy({root: LAPTOP0})});
        const sources = await p.discover();
        const core = sources.find(s => s.meta.chip === 'coretemp');
        expect(core.id.startsWith('hwmon/coretemp-')).toBe(true);
        const pkg = core.readings.find(r => r.rawLabel === 'Package id 0');
        expect(pkg.kind).toBe('temperature');
        expect(pkg.scaleMax).toBeGreaterThan(50);
        const [r] = await p.update(new Set([pkg.id]), now(0));
        expect(r.value).toBeGreaterThan(10);
        expect(r.available).toBe(true);
        for (const id of allIds(sources))
            expect(id.includes('hwmon0') || id.includes('hwmon1/')).toBe(false);
    });

    it('hwmon: headless has no sensors and does not throw', async () => {
        const p = new HwmonProvider({io: createIoSpy({root: HEADLESS})});
        expect(await p.discover()).toEqual([]);
    });

    it('P2: empty demand reads nothing', async () => {
        for (const P of [CpuProvider, MemoryProvider, NetworkProvider, HwmonProvider]) {
            const io = createIoSpy({root: LAPTOP0});
            const p = new P({io});
            await p.discover();
            io.reset();
            const out = await p.update(new Set(), now(0));
            expect(io.paths).toEqual([]);
            expect(out).toEqual([]);
        }
    });

    it('P3: missing/corrupt files never throw', async () => {
        for (const P of [CpuProvider, MemoryProvider, NetworkProvider, HwmonProvider]) {
            const p = new P({io: createIoSpy({root: '/nonexistent-root'})});
            expect(await p.discover()).toEqual([]);
            const out = await p.update(new Set(['cpu/total/usage', 'memory/ram/percent', 'net/total/rx', 'hwmon/x-y/temp1/temperature']), now(0));
            for (const r of out)
                expect(r.available).toBe(false);
        }
    });
});
