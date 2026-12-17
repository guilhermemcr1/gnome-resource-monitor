// Runs inside the test Shell: builds the menu cards for a made-up computer (24 threads, two
// batteries, hidden and renamed readings) and returns the problems found, one text each.
export async function checkCards(extensionUri) {
    const load = path => import(`${extensionUri}/${path}`);
    const [{Registry}, {HistoryStore}, {buildCards}, {splitPerCore}] = await Promise.all([
        load('src/core/registry.js'), load('src/core/history.js'), load('src/ui/menu/cards.js'), load('src/core/cores.js')]);
    const reading = (id, label, kind, unit) => ({id, label, kind, unit});
    const percent = (id, label) => reading(id, label, 'usage', '%');
    const rate = (id, label) => reading(id, label, 'rate', 'B/s');
    const threads = [...Array(24).keys()];
    const battery = name => ({id: `battery/${name}`, category: 'battery', label: `Battery ${name}`, readings: [
        percent(`battery/${name}/percent`, 'Charge'), reading(`battery/${name}/voltage`, 'Voltage', 'voltage', 'V')]});
    const net = (name, label) => ({id: `net/${name}`, category: 'network', label,
        readings: [rate(`net/${name}/rx`, 'Download'), rate(`net/${name}/tx`, 'Upload')]});
    const sources = [
        {id: 'cpu', category: 'cpu', label: 'Big CPU', readings: [percent('cpu/total/usage', 'Usage'),
            ...threads.map(i => percent(`cpu/core${i}/usage`, `Core ${i}`)),
            ...threads.map(i => reading(`cpu/core${i}/frequency`, `Core ${i} frequency`, 'frequency', 'Hz'))]},
        {id: 'memory/ram', category: 'memory', label: 'RAM', readings: [percent('memory/ram/percent', 'Usage'),
            reading('memory/ram/used', 'Used', 'memory', 'B'), reading('memory/ram/total', 'Total', 'memory', 'B')]},
        {id: 'hwmon/coretemp-x', category: 'sensors', label: 'coretemp', meta: {chip: 'coretemp'}, readings: [
            {...reading('hwmon/coretemp-x/temp1/temperature', 'Package id 0', 'temperature', '°C'), rawLabel: 'Package id 0'},
            {...reading('hwmon/coretemp-x/temp2/temperature', 'Core 0', 'temperature', '°C'), rawLabel: 'Core 0'}]},
        net('total', 'All interfaces'), net('wlan0', 'wlan0'), battery('BAT0'), battery('BAT1'),
    ];
    const values = {'battery/BAT0/percent': 41, 'battery/BAT1/percent': 87, 'hwmon/coretemp-x/temp1/temperature': 99,
        'hwmon/coretemp-x/temp2/temperature': 44};
    const registry = new Registry({providers: [{
        category: 'cpu', discover: async () => sources, destroy() {},
        update: async wanted => [...wanted].map(id => ({id, value: values[id] ?? 50, available: true})),
    }]});
    await registry.discoverAll({mono: 0, real: 0});
    registry.setMenuOpen(true);
    await registry.cycle({mono: 1e6, real: 1e6});
    const history = new HistoryStore(registry);

    // a label holds its text twice (itself and its inner actor): do not go into it
    const texts = root => (root.text === undefined ? root.get_children().flatMap(texts) : [root.text].filter(Boolean));
    const build = (hidden, aliases = {}) => {
        registry.setAliases(aliases);
        const cards = buildCards({registry, history, extensionPath: '', expanded: new Set(['cpu', 'network', 'battery/BAT0', 'battery/BAT1']),
            scrollView: null, wide: true, sources: registry.listSources(), visible: id => !hidden.includes(id)});
        const prefs = {temperatureUnit: 'celsius', networkUnit: 'bytes', decimals: 0, limits: {}, levelColors: false,
            colors: {}, graphColors: {}};
        const found = cards.map(card => {
            card.refresh(prefs);
            const list = texts(card.actor);
            card.actor.destroy();
            return list;
        });
        return {cards: found, card: text => found.find(list => list.includes(text)) ?? []};
    };
    const problems = [];
    const expect = (what, passed, got) => passed || problems.push(`${what}: ${JSON.stringify(got)}`);

    const full = build([]);
    const cpu = full.card('Big CPU');
    expect('core names on a 24 thread CPU', threads.every(i => cpu.includes(String(i))), cpu);
    expect('core clocks on a 24 thread CPU', threads.every(i => cpu.includes(`Core ${i} frequency`)), cpu);
    expect('both batteries', full.card('Battery BAT0').includes('41%') && full.card('Battery BAT1').includes('87%'), full.cards);

    const hidden = build(['net/total/rx', 'net/total/tx', 'battery/BAT1/percent', 'memory/ram/percent', 'hwmon/coretemp-x/temp1/temperature']);
    expect('interface left when the totals are hidden', hidden.cards.some(c => c.includes('wlan0')), hidden.cards);
    expect('battery left when its charge is hidden', hidden.card('Battery BAT1').includes('Voltage') &&
        !hidden.card('Battery BAT1').includes('87%'), hidden.card('Battery BAT1'));
    expect('memory left when its usage is hidden', hidden.card('RAM').includes('50 B / 50 B') && !hidden.card('RAM').includes('50%'), hidden.card('RAM'));
    const all = hidden.cards.flat().join('|');
    expect('hidden CPU temperature not shown', !all.includes('99') && all.includes('44'), all);

    const named = build([], {'cpu/core0/usage': 'P0', 'memory/ram/percent': 'Memo', 'net/total/rx': 'Baixa'});
    expect('given names', ['P0', 'Memo', 'Baixa'].every(name => named.cards.flat().includes(name)), named.cards);
    expect('cores are grouped', splitPerCore(sources[0].readings).cores.length === 24, null);
    history.destroy();
    registry.destroy();
    return problems;
}
