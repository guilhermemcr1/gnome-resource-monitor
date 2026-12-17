import {Registry} from '../../src/core/registry.js';
import {Scheduler} from '../../src/core/scheduler.js';

class FakeProvider {
    constructor(category, sources) {
        this.category = category;
        this.sources = sources;
        this.discoverCalls = 0;
        this.updates = [];
    }

    async discover() {
        this.discoverCalls++;
        return this.sources;
    }

    async update(wanted) {
        this.updates.push([...wanted]);
        return [...wanted].map(id => ({id, value: 1, available: true}));
    }

    destroy() {
        this.destroyed = true;
    }
}

const temp = (chip, id, rawLabel) => ({
    id: `hwmon/${chip}-x`, category: 'sensors', label: chip, meta: {chip},
    readings: [{id, kind: 'temperature', unit: '°C', rawLabel}],
});

const now = s => ({mono: s * 1e6, real: s * 1e6});

describe('registry', () => {
    it('demand is empty when nothing pinned and menu closed (FR-024)', async () => {
        const p = new FakeProvider('cpu', [{id: 'cpu', readings: [{id: 'cpu/total/usage', kind: 'usage', unit: '%'}]}]);
        const r = new Registry({providers: [p]});
        await r.discoverAll(now(0));
        expect(r.demand().size).toBe(0);
        await r.cycle(now(1));
        expect(p.updates.length).toBe(0);
    });

    it('collects pinned and, with menu open, everything not hidden', async () => {
        const p = new FakeProvider('cpu', [{id: 'cpu', readings: [
            {id: 'cpu/total/usage', kind: 'usage', unit: '%'},
            {id: 'cpu/core0/usage', kind: 'usage', unit: '%'},
            {id: 'cpu/core1/usage', kind: 'usage', unit: '%'},
        ]}]);
        const r = new Registry({providers: [p]});
        await r.discoverAll(now(0));
        r.setPinned(['cpu/total/usage']);
        expect([...r.demand()]).toEqual(['cpu/total/usage']);
        r.setMenuOpen(true);
        r.setHidden(['cpu/core1/usage']);
        expect([...r.demand()].sort()).toEqual(['cpu/core0/usage', 'cpu/total/usage']);
    });

    it('background ids are collected with the menu closed, and collected() tells which', async () => {
        const p = new FakeProvider('cpu', [{id: 'cpu', readings: [
            {id: 'cpu/total/usage', kind: 'usage', unit: '%'}, {id: 'cpu/load/1', kind: 'load', unit: ''}]}]);
        const r = new Registry({providers: [p]});
        await r.discoverAll(now(0));
        r.setBackground(['cpu/total/usage', 'not/there']);
        await r.cycle(now(1));
        expect(p.updates).toEqual([['cpu/total/usage']]);
        expect([r.collected('cpu/total/usage'), r.collected('cpu/load/1')]).toEqual([true, false]);
    });

    it('resolves cpu/cores/usage in numeric order', async () => {
        const readings = [10, 2, 1].map(n => ({id: `cpu/core${n}/usage`, kind: 'usage', unit: '%'}));
        const r = new Registry({providers: [new FakeProvider('cpu', [{id: 'cpu', readings}])]});
        await r.discoverAll(now(0));
        expect(r.resolve('cpu/cores/usage')).toEqual(['cpu/core1/usage', 'cpu/core2/usage', 'cpu/core10/usage']);
    });

    it('resolves sensor/cpu-temp by priority', async () => {
        const p = new FakeProvider('sensors', [
            temp('acpitz', 'hwmon/acpitz-x/temp1/temperature', null),
            temp('k10temp', 'hwmon/k10temp-x/temp1/temperature', 'Tctl'),
            {...temp('coretemp', 'hwmon/coretemp-x/temp1/temperature', 'Package id 0'),
                readings: [
                    {id: 'hwmon/coretemp-x/temp2/temperature', kind: 'temperature', unit: '°C', rawLabel: 'Core 0'},
                    {id: 'hwmon/coretemp-x/temp1/temperature', kind: 'temperature', unit: '°C', rawLabel: 'Package id 0'},
                ]},
        ]);
        const r = new Registry({providers: [p]});
        await r.discoverAll(now(0));
        expect(r.resolve('sensor/cpu-temp')).toEqual(['hwmon/coretemp-x/temp1/temperature']);
        p.sources = p.sources.slice(0, 2);
        await r.discoverAll(now(20));
        // coretemp is now 'gone' → falls back to k10temp
        expect(r.resolve('sensor/cpu-temp')).toEqual(['hwmon/k10temp-x/temp1/temperature']);
    });

    it('gone grace period: kept one rescan, removed on the next', async () => {
        const p = new FakeProvider('network', [{id: 'net/eth0', readings: [{id: 'net/eth0/rx', kind: 'rate', unit: 'B/s'}]}]);
        const r = new Registry({providers: [p]});
        await r.discoverAll(now(0));
        p.sources = [];
        await r.discoverAll(now(1));
        expect(r.getSource('net/eth0').state).toBe('gone');
        expect(r.getReading('net/eth0/rx').available).toBe(false);
        await r.discoverAll(now(2));
        expect(r.getSource('net/eth0')).toBeNull();
    });

    it('periodic rescan only touches providers with demand', async () => {
        const a = new FakeProvider('cpu', [{id: 'cpu', readings: [{id: 'cpu/total/usage', kind: 'usage', unit: '%'}]}]);
        const b = new FakeProvider('sensors', [temp('nvme', 'hwmon/nvme-x/temp1/temperature', 'Composite')]);
        const r = new Registry({providers: [a, b]});
        await r.discoverAll(now(0));
        r.setPinned(['cpu/total/usage']);
        await r.cycle(now(16));
        await r.cycle(now(32));
        expect(a.discoverCalls).toBe(3);
        expect(b.discoverCalls).toBe(1);
    });

    it('destroy calls providers destroy', async () => {
        const p = new FakeProvider('cpu', []);
        const r = new Registry({providers: [p]});
        r.destroy();
        expect(p.destroyed).toBe(true);
    });
});

describe('scheduler', () => {
    const fakeTimer = () => {
        const t = {added: [], removed: [], add: (ms, fn) => {
            t.added.push({ms, fn});
            return t.added.length;
        }, remove: id => t.removed.push(id)};
        return t;
    };

    it('runs the first cycle on start() before any timeout', async () => {
        const timer = fakeTimer();
        let ticks = 0;
        const s = new Scheduler({interval: 2, timer, onTick: async () => {
            ticks++;
        }});
        const first = s.start();
        expect(timer.added.length).toBe(1);
        expect(timer.added[0].ms).toBe(2000);
        await first;
        expect(ticks).toBe(1);
        s.destroy();
        expect(timer.removed).toEqual([1]);
    });

    it('skips a tick while the previous one is running', async () => {
        let release;
        const s = new Scheduler({interval: 1, timer: fakeTimer(), onTick: () => new Promise(res => (release = res))});
        const p1 = s.tick();
        expect(s.tick()).toBeNull();
        release();
        await p1;
        expect(s.tick()).not.toBeNull();
    });

    it('tells the cycles of the timer from the extra ones, which the graphs leave out', async () => {
        let release = () => {};
        const timer = fakeTimer();
        const s = new Scheduler({interval: 2, timer, onTick: () => new Promise(res => (release = res))});
        const first = s.start();
        expect(s.scheduledCycle).toBe(true);
        release();
        await first;
        const extra = s.tick(); // the menu was opened
        expect(s.scheduledCycle).toBe(false);
        timer.added[0].fn(); // the timer beats while the extra cycle runs: that cycle takes the beat
        expect(s.scheduledCycle).toBe(true);
        release();
        await extra;
        s.destroy();
    });

    it('detects resume from suspend via clock drift', async () => {
        let mono = 0, real = 0, resumed = 0;
        const s = new Scheduler({interval: 2, timer: fakeTimer(), onTick: async () => {}, onResume: () => resumed++,
            clock: {mono: () => mono, real: () => real}});
        await s.tick();
        mono += 2e6;
        real += 2e6;
        await s.tick();
        expect(resumed).toBe(0);
        mono += 2e6;
        real += 3600e6; // one hour suspended
        await s.tick();
        expect(resumed).toBe(1);
    });

    it('interval change reschedules', () => {
        const timer = fakeTimer();
        const s = new Scheduler({interval: 2, timer, onTick: async () => {}});
        s.start();
        s.setInterval(5);
        expect(timer.removed).toEqual([1]);
        expect(timer.added[1].ms).toBe(5000);
        s.destroy();
    });
});

describe('registry teardown', () => {
    it('a discovery still in flight when destroy() runs is dropped silently', async () => {
        const {Registry} = await import('../../src/core/registry.js');
        let release;
        const gate = new Promise(r => (release = r));
        const p = {
            category: 'cpu', _io: {},
            async discover() {
                await gate;
                return this._io.ok ? [] : [{id: 'cpu/x', readings: [{id: 'cpu/x/usage'}]}];
            },
            update: async () => [],
            destroy() {
                this._io = null;
            },
        };
        const reg = new Registry({providers: [p]});
        let emitted = 0;
        reg.connect('sources-changed', () => emitted++);
        const pending = reg.discoverAll({mono: 0, real: 0});
        reg.destroy();
        const logged = [];
        const orig = globalThis.logError;
        globalThis.logError = (...a) => logged.push(a);
        release();
        await pending;
        globalThis.logError = orig;
        expect(logged.length).toBe(0);
        expect(emitted).toBe(0);
        expect(reg.listSources().length).toBe(0);
    });
});

describe('compact network pair', () => {
    it('net/<iface>/rxtx resolves to [tx, rx], is demanded, named after the source', async () => {
        const {Registry} = await import('../../src/core/registry.js');
        const rate = (id, label) => ({id, label, kind: 'rate', unit: 'B/s', pinnable: true});
        const p = {
            category: 'network',
            discover: async () => [{id: 'net/total', label: 'All interfaces',
                readings: [rate('net/total/rx', 'Download'), rate('net/total/tx', 'Upload')]}],
            update: async wanted => [...wanted].map(id => ({id, value: id.endsWith('/tx') ? 100 : 2000, available: true})),
        };
        const reg = new Registry({providers: [p]});
        await reg.discoverAll({mono: 0, real: 0});
        reg.setPinned(['net/total/rxtx']);
        expect(reg.resolve('net/total/rxtx')).toEqual(['net/total/tx', 'net/total/rx']);
        expect([...reg.demand()].sort()).toEqual(['net/total/rx', 'net/total/tx']);
        await reg.cycle({mono: 1e6, real: 1e6});
        expect(reg.resolve('net/total/rxtx').map(id => reg.getReading(id).value)).toEqual([100, 2000]);
        expect(reg.getDisplayName('net/total/rxtx')).toBe('All interfaces');
        expect(reg.resolve('net/gone0/rxtx').map(id => reg.getReading(id))).toEqual([null, null]);
        reg.destroy();
    });

    it('tells when a helper process gives its first value', () => {
        const provider = {};
        const registry = new Registry({providers: [provider]});
        let calls = 0;
        registry.connect('first-reading', () => calls++);
        provider.onFirstReading();
        expect(calls).toBe(1);
    });
});
