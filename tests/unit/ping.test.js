import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import {validHost, parsePingLine, PingWindow} from '../../src/providers/ping/parse.js';
import {Registry} from '../../src/core/registry.js';
import {PingProvider} from '../../src/providers/ping/provider.js';

const sleep = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    r();
    return GLib.SOURCE_REMOVE;
}));

describe('ping parsing', () => {
    it('accepts names and addresses, never options or paths', () => {
        for (const host of ['1.1.1.1', 'example.com', '::1', 'fe80::1%wlan0', 'meu_servidor', 'ação.com.br'])
            expect(validHost(host)).toBe(true);
        for (const host of ['', '-f', '--help', 'a b', 'a/b', '$(x)', 'a;b', 'x'.repeat(300), null])
            expect(validHost(host)).toBe(false);
    });

    it('reads answers and lost probes', () => {
        expect(parsePingLine('64 bytes from 1.1.1.1: icmp_seq=3 ttl=57 time=12.9 ms')).toEqual({seq: 3, ms: 12.9});
        expect(parsePingLine('no answer yet for icmp_seq=4')).toEqual({seq: 4, ms: null});
        expect(parsePingLine('From 10.0.0.1 icmp_seq=5 Destination Host Unreachable')).toEqual({seq: 5, ms: null});
        expect(parsePingLine('PING 1.1.1.1 (1.1.1.1) 56(84) bytes of data.')).toBeNull();
    });
});

describe('ping window', () => {
    it('averages the answers and counts the losses inside the window', () => {
        const w = new PingWindow();
        w.add({seq: 1, ms: 1000}, 0);
        w.add({seq: 2, ms: 10}, 50);
        w.add({seq: 3, ms: null}, 60);
        w.add({seq: 4, ms: 30}, 70);
        w.add({seq: 5, ms: 20}, 80);
        expect(w.stats(100, 60)).toEqual({last: 20, avg: 20, loss: 25});
    });

    it('a late answer replaces the loss; a restart does not mix sequence numbers', () => {
        const w = new PingWindow();
        w.add({seq: 1, ms: null}, 0);
        w.add({seq: 1, ms: 900}, 1);
        expect(w.stats(1, 10)).toEqual({last: 900, avg: 900, loss: 0});
        w.restart();
        w.add({seq: 1, ms: 100}, 2);
        expect(w.stats(2, 10)).toEqual({last: 100, avg: 500, loss: 0});
    });

    it('counts new probes only, so a graph can draw each one once', () => {
        const w = new PingWindow();
        w.add({seq: 1, ms: null}, 0);
        w.add({seq: 1, ms: 900}, 1); // late answer to the same probe
        w.add({seq: 2, ms: 30}, 2);
        expect(w.added).toBe(2);
    });

    it('is empty before the first probe and keeps the latest one in a short window', () => {
        const w = new PingWindow();
        expect(w.stats(0, 10)).toEqual({last: null, avg: null, loss: null});
        w.add({seq: 1, ms: 5}, 0);
        expect(w.stats(100, 10).last).toBe(5);
    });
});

describe('ping provider', () => {
    const fakePing = script => {
        const path = `${GLib.dir_make_tmp('rm-ping-XXXXXX')}/ping`;
        GLib.file_set_contents(path, `#!/bin/sh\n${script}\n`);
        Gio.File.new_for_path(path).set_attribute_uint32('unix::mode', 0o755, Gio.FileQueryInfoFlags.NONE, null);
        return path;
    };
    const ids = ['last', 'avg', 'loss'].map(m => `ping/host.test/${m}`);
    const config = {targets: [{host: 'host.test', name: 'Casa'}, {host: '-f', name: 'bad'}], interval: 5, window: 60};

    it('announces only valid targets and starts nothing until a reading is wanted', async () => {
        const p = new PingProvider({findProgram: () => '/bin/false'});
        p.configurePing(config);
        const sources = await p.discover();
        expect(sources.map(s => [s.id, s.label])).toEqual([['ping/host.test', 'Casa']]);
        expect(sources[0].readings.map(r => r.id)).toEqual(ids);
        p.destroy();
    });

    it('measures through the program and stops it when nobody needs it', async () => {
        const p = new PingProvider({findProgram: () => fakePing(
            'echo "64 bytes from x: icmp_seq=1 ttl=1 time=10.0 ms"; echo "64 bytes from x: icmp_seq=2 ttl=1 time=20.0 ms"; exec sleep 30')});
        p.configurePing(config);
        await p.discover();
        const before = await p.update(new Set(ids));
        expect(before.map(r => [r.value, r.failed])).toEqual([[null, false], [null, false], [null, false]]);
        await sleep(300);
        expect((await p.update(new Set(ids))).map(r => r.value)).toEqual([20, 15, 0]);
        const {proc} = p._targets.get('host.test');
        expect(proc.running).toBe(true);
        p.idle();
        expect(proc.running).toBe(false);
        p.destroy();
    });

    it('an unknown host is reported as failed and stays so while it is retried', async () => {
        let now = 0;
        const p = new PingProvider({findProgram: () => fakePing('exit 2'), clock: () => now});
        p.configurePing(config);
        await p.discover();
        await p.update(new Set(ids));
        await sleep(300);
        for (const second of [2, 20, 22]) {
            now = second * 1e6;
            const [last, , loss] = await p.update(new Set(ids));
            expect([last.value, last.failed, last.available, loss.value]).toEqual([null, true, true, 100]);
        }
        p.destroy();
    });

    it('without answers the program starts again, so a new address behind the name is found', async () => {
        let now = 0;
        const p = new PingProvider({findProgram: () => fakePing(
            'i=0; while [ $i -lt 100 ]; do i=$((i+1)); echo "no answer yet for icmp_seq=$i"; sleep 0.1; done'), clock: () => now});
        p.configurePing(config);
        await p.discover();
        const pidAt = async second => {
            now = second * 1e6;
            await p.update(new Set(ids));
            await sleep(150);
            return p._targets.get('host.test').proc.pid;
        };
        const first = await pidAt(0);
        expect(await pidAt(14)).toBe(first);
        const second = await pidAt(15);
        expect(second === first).toBe(false);
        expect(await pidAt(20)).toBe(second);
        expect((await p.update(new Set(ids)))[0].failed).toBe(true);
        p.destroy();
    });

    it('a new name for an address is announced', async () => {
        const registry = new Registry({providers: [new PingProvider({findProgram: () => '/bin/false'})]});
        const named = name => ({targets: [{host: 'host.test', name}], interval: 5, window: 60});
        let changes = 0;
        registry.connect('sources-changed', () => changes++);
        for (const name of ['A', 'B', 'B']) {
            registry.configurePing(named(name));
            await registry.discoverAll();
        }
        expect(changes).toBe(2);
        registry.destroy();
    });

    it('a removed address leaves the registry at once', async () => {
        const registry = new Registry({providers: [new PingProvider({findProgram: () => fakePing('exit 2')})]});
        const list = hosts => ({targets: hosts.map(host => ({host, name: 'Router'})), interval: 5, window: 60});
        registry.configurePing(list(['old.test']));
        await registry.discoverAll();
        registry.configurePing(list(['new.test']));
        await registry.discoverAll();
        expect(registry.listSources().map(s => s.id)).toEqual(['ping/new.test']);
        expect(registry.describe('ping/old.test/last')).toBe(null);
        registry.destroy();
    });

    it('without the program the source says why', async () => {
        const p = new PingProvider({findProgram: () => null});
        p.configurePing(config);
        const [source] = await p.discover();
        expect(source.state).toBe('unsupported');
        p.destroy();
    });
});
