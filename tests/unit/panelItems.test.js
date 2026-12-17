import * as pi from '../../src/core/panelItems.js';

describe('panel items', () => {
    it('unpacks with defaults for omitted keys', () => {
        expect(pi.unpackItems([{id: 'cpu/total/usage'}])).toEqual([
            {id: 'cpu/total/usage', format: 'text', showIcon: true, showLabel: false, max: 0, label: '', levelColor: true},
        ]);
        expect(pi.unpackItems([{id: 'net/total/rx', format: 'bar', 'show-icon': false, 'show-label': true, max: 1e6}])[0])
            .toEqual({id: 'net/total/rx', format: 'bar', showIcon: false, showLabel: true, max: 1e6, label: '', levelColor: true});
    });

    it('drops invalid dicts without throwing', () => {
        expect(pi.unpackItems([{format: 'text'}, {id: 'bad'}, {id: 'cpu/total/usage', format: 'pie'}, null, 5])).toEqual([]);
        expect(pi.unpackItems(null)).toEqual([]);
    });

    it('round-trips through dicts, omitting defaults', () => {
        const items = pi.unpackItems([{id: 'a/b', format: 'graph', 'show-label': true}]);
        expect(pi.toDicts(items)).toEqual([{id: 'a/b', format: 'graph', 'show-label': true}]);
    });

    it('packs to an aa{sv} variant', () => {
        const v = pi.packItems([{id: 'a/b', format: 'bar', showIcon: false, showLabel: false, max: 10}]);
        expect(v.get_type_string()).toBe('aa{sv}');
        expect(v.recursiveUnpack()).toEqual([{id: 'a/b', format: 'bar', 'show-icon': false, max: 10}]);
    });

    it('bar needs a scale; graph accepts any numeric reading', () => {
        const pct = {kind: 'usage', unit: '%', scaleMax: 100};
        const rate = {kind: 'rate', unit: 'B/s'};
        expect(pi.allowedFormats(pct)).toEqual(['text', 'bar', 'graph']);
        expect(pi.allowedFormats(rate)).toEqual(['text', 'graph']);
        expect(pi.allowedFormats(rate, {max: 1e6})).toEqual(['text', 'bar', 'graph']);
        expect(pi.allowedFormats({kind: 'state'})).toEqual(['text']);
        expect(pi.isFormatAllowed(rate, {format: 'bar', max: 0})).toBe(false);
    });

    it('reorders and removes', () => {
        const items = ['a/1', 'a/2', 'a/3'].map(id => ({id}));
        expect(pi.move(items, 0, 2).map(i => i.id)).toEqual(['a/2', 'a/3', 'a/1']);
        expect(pi.move(items, 0, 9).map(i => i.id)).toEqual(['a/1', 'a/2', 'a/3']);
        expect(pi.removeAt(items, 1).map(i => i.id)).toEqual(['a/1', 'a/3']);
    });

    it('per-core switch swaps the cpu usage id', () => {
        const items = [{id: 'cpu/total/usage', format: 'text'}, {id: 'memory/ram/percent', format: 'text'}];
        const on = pi.setPerCore(items, true);
        expect(on[0].id).toBe('cpu/cores/usage');
        expect(pi.hasPerCore(on)).toBe(true);
        expect(pi.setPerCore(on, false)[0].id).toBe('cpu/total/usage');
        expect(pi.setPerCore([{id: 'net/total/rx'}], true)[0].id).toBe('cpu/cores/usage');
    });
});

describe('compact network pair formats', () => {
    it('only text is allowed for net/<iface>/rxtx', async () => {
        const {allowedFormats} = await import('../../src/core/panelItems.js');
        const rate = {kind: 'rate', unit: 'B/s'};
        expect(allowedFormats(rate, {id: 'net/total/rxtx'})).toEqual(['text']);
        expect(allowedFormats(rate, {id: 'net/total/rx'})).toEqual(['text', 'graph']);
    });
});

describe('panel item names', () => {
    it('label round-trips; empty label is omitted', async () => {
        const {unpackItems, toDicts} = await import('../../src/core/panelItems.js');
        const [a, b] = unpackItems([{id: 'cpu/total/usage', label: '  Processador '}, {id: 'memory/ram/percent'}]);
        expect(a.label).toBe('Processador');
        expect(b.label).toBe('');
        expect(toDicts([a, b])).toEqual([{id: 'cpu/total/usage', format: 'text', label: 'Processador'},
            {id: 'memory/ram/percent', format: 'text'}]);
    });

    it('default short names say what the reading is, alias and custom label win', async () => {
        const {defaultPanelName, panelName} = await import('../../src/core/names.js');
        const sources = {'net/wlp0s20f3': {label: 'wlp0s20f3'}, 'disk/nvme0n1': {label: 'nvme0n1'},
            'fs/_home': {label: '/home'}, 'hwmon/coretemp-coretemp.0': {label: 'CPU (coretemp)'}};
        const readings = {'hwmon/coretemp-coretemp.0/temp1/temperature': {label: 'Package id 0'},
            'cpu/core3/usage': {label: 'Core 3'}};
        const aliases = {'hwmon/nvme-nvme0/temp1/temperature': 'SSD'};
        const reg = {getSource: id => sources[id] ?? null, describe: id => readings[id] ?? null,
            aliasFor: id => aliases[id] ?? null};
        const n = id => defaultPanelName(reg, id);
        expect(n('cpu/total/usage')).toBe('CPU');
        expect(n('cpu/cores/usage')).toBe('CPU');
        expect(n('sensor/cpu-temp')).toBe('CPU');
        expect(n('cpu/core3/usage')).toBe('Core 3');
        expect(n('memory/ram/percent')).toBe('RAM');
        expect(n('memory/swap/percent')).toBe('Swap');
        expect(n('gpu/primary/usage')).toBe('GPU');
        expect(n('gpu/0000:01:00.0/temperature')).toBe('GPU');
        expect(n('net/total/rxtx')).toBe('Network');
        expect(n('net/wlp0s20f3/rx')).toBe('wlp0s20f3');
        expect(n('disk/nvme0n1/read')).toBe('nvme0n1');
        expect(n('fs/_home/percent')).toBe('/home');
        expect(n('battery/BAT1/percent')).toBe('Battery');
        expect(n('hwmon/coretemp-coretemp.0/temp1/temperature')).toBe('Package id 0');
        expect(n('hwmon/nvme-nvme0/temp1/temperature')).toBe('SSD');
        expect(panelName(reg, {id: 'cpu/total/usage', label: 'Proc'})).toBe('Proc');
        expect(panelName(reg, {id: 'cpu/total/usage', label: '  '})).toBe('CPU');
    });
});

describe('CPU frequency switch', () => {
    it('inserts after CPU usage (or first) and removes', () => {
        const list = [{id: 'memory/ram/percent'}, {id: 'cpu/total/usage'}, {id: 'net/total/rxtx'}];
        const on = pi.setFrequency(list, true);
        expect(on.map(i => i.id)).toEqual(['memory/ram/percent', 'cpu/total/usage', 'cpu/total/frequency', 'net/total/rxtx']);
        expect(pi.hasFrequency(on)).toBe(true);
        expect(pi.setFrequency(on, true)).toBe(on);
        expect(pi.setFrequency([{id: 'net/total/rxtx'}], true)[0].id).toBe('cpu/total/frequency');
        expect(pi.setFrequency(on, false).map(i => i.id)).toEqual(['memory/ram/percent', 'cpu/total/usage', 'net/total/rxtx']);
    });
});

describe('panel item level color', () => {
    it('is on by default and only stored when turned off', () => {
        const [off] = pi.unpackItems([{id: 'cpu/total/usage', 'level-color': false}]);
        expect(off.levelColor).toBe(false);
        expect(pi.toDicts([off])).toEqual([{id: 'cpu/total/usage', format: 'text', 'level-color': false}]);
    });
});

describe('ping reading in the top bar', () => {
    it('adds, switches and removes the reading of one address only', () => {
        const start = pi.unpackItems([{id: 'cpu/total/usage'}, {id: 'ping/1.1.1.10/last'}]);
        const added = pi.setPingMetric(start, '1.1.1.1', 'last');
        expect(added.map(i => i.id)).toEqual(['cpu/total/usage', 'ping/1.1.1.10/last', 'ping/1.1.1.1/last']);
        const avg = pi.setPingMetric(added, '1.1.1.1', 'avg');
        expect(pi.pingMetric(avg, '1.1.1.1')).toBe('avg');
        expect(pi.pingMetric(avg, '1.1.1.10')).toBe('last');
        expect(pi.setPingMetric(avg, '1.1.1.1', null).map(i => i.id)).toEqual(['cpu/total/usage', 'ping/1.1.1.10/last']);
    });
});
