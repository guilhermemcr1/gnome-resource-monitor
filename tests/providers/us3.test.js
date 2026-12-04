import {createIoSpy, fixture} from '../helpers/ioSpy.js';
import {DiskProvider} from '../../src/providers/disk/provider.js';
import {FilesystemProvider} from '../../src/providers/filesystem/provider.js';
import {ProcessesProvider} from '../../src/providers/processes/provider.js';
import {CpuProvider} from '../../src/providers/cpu/provider.js';

const LAPTOP0 = fixture('laptop-intel-nvidia/t0');
const LAPTOP1 = fixture('laptop-intel-nvidia/t1');
const HEADLESS = fixture('headless-no-sensors');
const now = s => ({mono: s * 1e6, real: s * 1e6});

describe('US3 providers', () => {
    it('disk: whole disks + total, nvme temperature associated via device link', async () => {
        const p = new DiskProvider({io: createIoSpy({root: LAPTOP0})});
        const sources = await p.discover();
        const nvme = sources.find(s => s.id === 'disk/nvme0n1');
        expect(!!nvme).toBe(true);
        expect(nvme.readings.map(r => r.id)).toContain('disk/nvme0n1/temperature');
        expect(sources.some(s => s.id.includes('loop'))).toBe(false);
        const want = new Set(['disk/total/read', 'disk/nvme0n1/temperature']);
        await p.update(want, now(0));
        p._io = createIoSpy({root: LAPTOP1});
        const rs = await p.update(want, now(2));
        expect(rs.find(r => r.id === 'disk/total/read').value >= 0).toBe(true);
        expect(rs.find(r => r.id === 'disk/nvme0n1/temperature').value).toBeGreaterThan(10);
    });

    it('filesystem: never queries network mounts', async () => {
        const io = createIoSpy({root: LAPTOP0});
        const p = new FilesystemProvider({io});
        const sources = await p.discover();
        const want = new Set(sources.flatMap(s => s.readings.map(r => r.id)));
        await p.update(want, now(0));
        const queried = io.paths.filter(x => !x.startsWith('/proc'));
        expect(queried.some(x => x.startsWith('/var/lib/nfs') || x.includes('gvfs') || x.startsWith('/run/user'))).toBe(false);
        expect(sources.map(s => s.label)).toContain('/');
    });

    it('filesystem: only demanded mounts are queried', async () => {
        const io = createIoSpy({root: HEADLESS});
        const p = new FilesystemProvider({io});
        await p.discover();
        io.reset();
        await p.update(new Set(), now(0));
        expect(io.paths).toEqual([]);
    });

    it('processes: discover does not list PIDs; nothing read without demand', async () => {
        const io = createIoSpy({root: LAPTOP0});
        const p = new ProcessesProvider({io});
        const sources = await p.discover();
        expect(sources[0].readings[0].pinnable).toBe(false);
        expect(io.paths.some(x => x === '/proc')).toBe(false);
        io.reset();
        expect(await p.update(new Set(), now(0))).toEqual([]);
        expect(io.paths).toEqual([]);
    });

    it('processes: real /proc gives a top-5 list (second sample has cpu%)', async () => {
        const p = new ProcessesProvider({io: createIoSpy({root: '/'})});
        await p.discover();
        const want = new Set(['processes/top']);
        const [first] = await p.update(want, now(0));
        expect(first.value.ram.length).toBe(5);
        expect(first.value.cpu.every(x => x.cpuPercent === null)).toBe(true);
        const [second] = await p.update(want, now(1));
        expect(second.value.cpu.length).toBe(5);
    });

    it('cpu: frequency and load average readings', async () => {
        const p = new CpuProvider({io: createIoSpy({root: LAPTOP0})});
        const ids = (await p.discover()).flatMap(s => s.readings.map(r => r.id));
        expect(ids).toContain('cpu/total/frequency');
        expect(ids).toContain('cpu/load/15');
        const rs = await p.update(new Set(['cpu/total/frequency', 'cpu/load/1']), now(0));
        expect(rs.find(r => r.id === 'cpu/total/frequency').value).toBeGreaterThan(1e8);
        expect(rs.find(r => r.id === 'cpu/load/1').available).toBe(true);
    });
});
