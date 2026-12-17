// The cards of the details menu, one builder per question the data answers. Each builder
// receives the menu context and returns objects with {actor, refresh(prefs)}; a card whose
// readings do not exist (or are all hidden) is simply not built.
// Values are written in the theme's text color and only a medium or high level colors them:
// the color of each kind of data belongs to its chart.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {_} from '../../core/i18n.js';
import {CPU_TEMP} from '../../core/ids.js';
import {splitPerCore} from '../../core/cores.js';
import {formatReading, DASH} from '../../core/format.js';
import {graphColor, levelInk} from '../../core/levels.js';
import {categoryIcon} from '../icons.js';
import {TrendChart, HeatStrip, MirrorChart, PulseChart, Meter} from './charts.js';
import {Card, Figure, column, row, label, valueLabel, setText, setColor} from './widgets.js';
import {Details, sourceNote} from './details.js';

const RATE_FLOOR = 50 * 1024; // bytes/s: below this a rate graph stays near the middle line
const PING_FLOOR = 40; // ms
const COOL = 20, HOT = 110; // °C: ends of the temperature bars
const FEW_CORES = 16; // more than this: narrower blocks, with the clocks in the details

/**
 * Context shared by every builder.
 * @typedef {{registry: object, history: object, extensionPath: string, expanded: Set<string>,
 *   scrollView: object, sources: object[], visible: (id: string) => boolean, wide: boolean}} MenuContext
 */

function groupsOf(ctx, sources, skip = () => false) {
    return sources
        .map(source => ({source, readings: source.readings.filter(d => ctx.visible(d.id) && !skip(d))}))
        .filter(g => g.readings.length);
}

/** The name the user gave to a reading (Sensors page), or the card's own title. */
const nameOf = (ctx, id, title) => ctx.registry.aliasFor(id) ?? title;

/** Formatted value; a hidden reading counts as missing. */
const textOf = (ctx, id, prefs) => (ctx.visible(id) ? formatReading(ctx.registry.getReading(id), prefs) : DASH);

const anyVisible = (ctx, source) => source.readings.some(d => ctx.visible(d.id));

const known = (...texts) => texts.filter(t => t && t !== DASH).join(' · ');

const fill = (template, text) => (text === DASH ? '' : template.replace('%s', () => text));

function makeCard(ctx, {key, title, category, groups = [], titles = false}) {
    const details = groups.length ? new Details({registry: ctx.registry, groups, titles}) : null;
    return new Card({key, title, icon: categoryIcon(ctx.extensionPath, category), details,
        expanded: ctx.expanded, scrollView: ctx.scrollView});
}

/** A name · amount · value line with its bar below; without `bar`, only the name and amount. */
class MeterLine {
    constructor(name, bar = true) {
        this.actor = column('rm-meter-line', {x_expand: true});
        const top = row('rm-menu-row');
        this._amount = label('rm-dim');
        this._value = valueLabel('rm-strong');
        top.add_child(label('', {text: name, x_expand: true}));
        top.add_child(this._amount);
        top.add_child(this._value);
        this._meter = new Meter();
        this._value.visible = this._meter.actor.visible = bar;
        this.actor.add_child(top);
        this.actor.add_child(this._meter.actor);
    }

    refresh({reading, text, amount = '', color, ink = null}) {
        setText(this._amount, amount);
        setText(this._value, text);
        setColor(this._value, ink);
        this._meter.refresh(reading?.value, color);
    }
}

// ---- processor: the total and its temperature, then one strip per core ----

/** One line per core: name, strip with its past, usage and clock; the numbers stay aligned. */
function coreBlocks(ctx, cores) {
    const dense = cores.length > FEW_CORES;
    const blocks = Math.min(cores.length, (ctx.wide ? 2 : 1) * (dense ? 2 : 1));
    const perBlock = Math.ceil(cores.length / blocks);
    const actor = row('rm-cores-blocks', {x_expand: true});
    actor.layout_manager.homogeneous = true;
    const cells = [];
    for (let start = 0; start < cores.length; start += perBlock) {
        const layout = new Clutter.GridLayout({column_spacing: 8, row_spacing: 1});
        const block = new St.Widget({layout_manager: layout, x_expand: true, y_align: Clutter.ActorAlign.START});
        cores.slice(start, start + perBlock).forEach((core, line) => {
            const alias = [core.usage, core.frequency].map(d => d && ctx.registry.aliasFor(d.id)).find(Boolean);
            layout.attach(label('rm-dim rm-core-name', {text: alias ?? String(core.index)}), 0, line, 1, 1);
            const value = valueLabel('rm-core-value');
            layout.attach(value, 2, line, 1, 1);
            const strip = core.usage ? new HeatStrip({history: ctx.history.get(core.usage.id)}) : null;
            if (strip)
                layout.attach(strip.actor, 1, line, 1, 1);
            const clock = core.frequency ? valueLabel('rm-dim rm-core-clock') : null;
            if (clock)
                layout.attach(clock, 3, line, 1, 1);
            cells.push({core, value, strip, clock});
        });
        actor.add_child(block);
    }
    return {
        actor,
        refresh(prefs) {
            for (const {core, value, strip, clock} of cells) {
                if (core.usage) {
                    const reading = ctx.registry.getReading(core.usage.id);
                    setText(value, formatReading(reading, {...prefs, decimals: 0}));
                    setColor(value, levelInk(reading, prefs));
                    strip.refresh(prefs.graphColors.cpu);
                }
                if (clock)
                    setText(clock, formatReading(ctx.registry.getReading(core.frequency.id), prefs));
            }
        },
    };
}

/** A big number beside its own history. */
function figureWithTrend(ctx, {id, color, caption = () => '', chart = null}) {
    const actor = row('rm-figure-row', {x_expand: true});
    const figure = new Figure();
    const trend = chart ?? new TrendChart({histories: [ctx.history.get(id)]});
    actor.add_child(figure.actor);
    actor.add_child(trend.actor);
    return {
        actor,
        refresh(prefs) {
            const reading = ctx.registry.getReading(id);
            figure.refresh(formatReading(reading, prefs), caption(prefs), levelInk(reading, prefs));
            trend.refresh(graphColor(reading, color, prefs), prefs.colors.high);
        },
    };
}

/** Card made of parts with {actor, refresh}; `note` is the small text beside the title. */
function composed(card, parts, note = () => '') {
    parts.forEach(part => card.addBody(part.actor));
    return {
        actor: card.actor,
        refresh(prefs) {
            card.setNote(note(prefs));
            parts.forEach(part => part.refresh(prefs));
            card.refresh(prefs);
        },
    };
}

const exists = (ctx, id) => ctx.registry.resolve(id).some(one => ctx.visible(one) && ctx.registry.describe(one));

function cpuCards(ctx) {
    return ctx.sources.filter(s => s.category === 'cpu' && anyVisible(ctx, s)).map(source => {
        const split = splitPerCore(source.readings.filter(d => ctx.visible(d.id)));
        const dense = split.cores.length > FEW_CORES;
        const cores = dense ? split.cores.filter(c => c.usage).map(c => ({...c, frequency: null})) : split.cores;
        const rest = dense ? [...split.rest, ...split.cores.map(c => c.frequency).filter(Boolean)] : split.rest;
        const usage = 'cpu/total/usage';
        const card = makeCard(ctx, {
            key: source.id, title: nameOf(ctx, usage, _('Processor')), category: 'cpu',
            groups: groupsOf(ctx, [{...source, readings: rest}], d => d.id === usage),
        });
        const figures = [
            {id: usage, color: 'cpu', caption: prefs => fill('%s', textOf(ctx, 'cpu/total/frequency', prefs))},
            {id: CPU_TEMP, color: 'temperature', caption: () => _('Temperature')},
        ].filter(f => exists(ctx, f.id)).map(f => figureWithTrend(ctx, f));
        const top = ctx.wide ? row('rm-pair', {x_expand: true}) : column('rm-pair', {x_expand: true});
        top.layout_manager.homogeneous = true;
        figures.forEach(f => top.add_child(f.actor));
        const parts = [{actor: top, refresh: prefs => figures.forEach(f => f.refresh(prefs))}];
        if (cores.length)
            parts.push(coreBlocks(ctx, cores));
        return {...composed(card, parts, () => source.label), fullWidth: true};
    });
}

// ---- memory: how much is left, and whether it is growing ----

function memoryCards(ctx) {
    const kinds = [['ram', 'memory'], ['swap', 'swap']]
        .map(([key, color]) => ({color, source: ctx.sources.find(s => s.id === `memory/${key}`)}))
        .filter(({source}) => source && anyVisible(ctx, source));
    if (!kinds.length)
        return [];
    const lines = kinds.map(({source, color}) => {
        const id = `${source.id}/percent`;
        const line = new MeterLine(nameOf(ctx, id, source.label), ctx.visible(id));
        return {
            actor: line.actor,
            refresh(prefs) {
                const reading = ctx.registry.getReading(id);
                line.refresh({
                    reading, text: textOf(ctx, id, prefs), color: graphColor(reading, color, prefs), ink: levelInk(reading, prefs),
                    amount: ['used', 'total'].map(f => textOf(ctx, `${source.id}/${f}`, prefs)).filter(t => t !== DASH).join(' / '),
                });
            },
        };
    });
    const drawn = kinds.filter(({source}) => ctx.visible(`${source.id}/percent`));
    const parts = [...lines];
    if (drawn.length) {
        const trend = new TrendChart({histories: drawn.map(({source}) => ctx.history.get(`${source.id}/percent`))});
        parts.push({actor: trend.actor, refresh: prefs => trend.refresh(...drawn.map(({color}) => prefs.graphColors[color]))});
    }
    return [composed(makeCard(ctx, {key: 'memory', title: _('Memory'), category: 'memory'}), parts)];
}

// ---- graphics ----

function gpuCards(ctx) {
    return ctx.sources.filter(s => s.category === 'gpu' && (anyVisible(ctx, s) || s.state !== 'active')).map(source => {
        const id = metric => `${source.id}/${metric}`;
        const usage = exists(ctx, id('usage')), memory = exists(ctx, id('vram_used')) && exists(ctx, id('vram_total'));
        const shown = new Set([usage && 'usage', 'temperature', ...memory ? ['vram_used', 'vram_total'] : []].map(id));
        const card = makeCard(ctx, {
            key: source.id, title: nameOf(ctx, id('usage'), source.label), category: 'gpu',
            groups: groupsOf(ctx, [source], d => shown.has(d.id)),
        });
        const parts = [];
        if (usage)
            parts.push(figureWithTrend(ctx, {id: id('usage'), color: 'gpu', caption: prefs => fill('%s', textOf(ctx, id('frequency'), prefs))}));
        if (memory) {
            const line = new MeterLine(_('Video memory'));
            parts.push({
                actor: line.actor,
                refresh(prefs) {
                    const used = ctx.registry.getReading(id('vram_used'))?.value, total = ctx.registry.getReading(id('vram_total'))?.value;
                    line.actor.visible = total !== 0;
                    const reading = {value: 100 * used / total, unit: '%', available: Number.isFinite(used)};
                    line.refresh({reading, text: formatReading(reading, {...prefs, decimals: 0}), color: prefs.graphColors.gpu,
                        amount: Number.isFinite(used) ? `${textOf(ctx, id('vram_used'), prefs)} / ${textOf(ctx, id('vram_total'), prefs)}` : ''});
                },
            });
        }
        return composed(card, parts, prefs => sourceNote(ctx.registry.getSource(source.id)) || fill('%s', textOf(ctx, id('temperature'), prefs)));
    });
}

// ---- temperatures: which part is near its limit ----

function sensorCards(ctx) {
    const groups = groupsOf(ctx, ctx.sources.filter(s => s.category === 'sensors'));
    if (!groups.length)
        return [];
    const fans = groups.flatMap(g => g.readings).filter(d => d.kind === 'fan_speed');
    const card = makeCard(ctx, {key: 'sensors', title: _('Temperatures'), category: 'sensors', groups, titles: true});
    const layout = new Clutter.GridLayout({column_spacing: 10, row_spacing: 5});
    const grid = new St.Widget({layout_manager: layout, x_expand: true});
    const lines = groups.map(({source, readings}) => ({source, readings: readings.filter(d => d.kind === 'temperature')}))
        .filter(g => g.readings.length)
        .map(({source, readings}, i) => {
            const meter = new Meter(), value = valueLabel('rm-strong');
            const name = label('rm-sensor-name', {text: source.label});
            [name, meter.actor, value].forEach((actor, at) => layout.attach(actor, at, i, 1, 1));
            return {readings, meter, value};
        });
    return [composed(card, lines.length ? [{
        actor: grid,
        refresh(prefs) {
            for (const {readings, meter, value} of lines) {
                // each part shows its hottest sensor
                const hottest = readings.map(d => ctx.registry.getReading(d.id))
                    .filter(r => r && r.available !== false && Number.isFinite(r.value))
                    .reduce((top, r) => (top && top.value >= r.value ? top : r), null);
                setText(value, formatReading(hottest, {...prefs, decimals: 0}));
                setColor(value, levelInk(hottest, prefs));
                meter.refresh(hottest?.value, graphColor(hottest, 'temperature', prefs),
                    {min: COOL, max: HOT, mark: prefs.limits.temperature?.high ?? null});
            }
        },
    }] : [], prefs => known(...fans.map(d => formatReading(ctx.registry.getReading(d.id), prefs))))];
}

// ---- battery ----

function batteryCard(ctx, battery, title, extra) {
    const id = field => `${battery.id}/${field}`;
    const card = makeCard(ctx, {
        key: battery.id, title: nameOf(ctx, id('percent'), title), category: 'battery',
        groups: groupsOf(ctx, [battery, ...extra], d => d.id === id('percent') || d.id === id('state')),
    });
    const line = row('rm-battery', {x_expand: true});
    const meter = new Meter(), value = valueLabel('rm-strong');
    line.add_child(meter.actor);
    line.add_child(value);
    return composed(card, ctx.visible(id('percent')) ? [{
        actor: line,
        refresh(prefs) {
            const charge = ctx.registry.getReading(id('percent'));
            setText(value, formatReading(charge, {...prefs, decimals: 0}));
            meter.refresh(charge?.value, prefs.graphColors.battery);
        },
    }] : [], prefs => known(textOf(ctx, id('state'), prefs), textOf(ctx, id('time'), prefs)));
}

/** One card per battery; the AC adapter goes in the details of the first one. */
function batteryCards(ctx) {
    const sources = ctx.sources.filter(s => s.category === 'battery' && anyVisible(ctx, s));
    const adapter = sources.filter(s => s.id === 'battery/ac');
    const batteries = sources.filter(s => s.id !== 'battery/ac');
    if (!batteries.length)
        return adapter.map(source => makeCard(ctx, {key: source.id, title: source.label, category: 'battery', groups: groupsOf(ctx, [source])}));
    return batteries.map((battery, i) =>
        batteryCard(ctx, battery, batteries.length > 1 ? battery.label : _('Battery'), i ? [] : adapter));
}

// ---- ping: is it steady, and was any answer lost ----

function pingCards(ctx) {
    return ctx.sources.filter(s => s.category === 'ping' && anyVisible(ctx, s)).map(source => {
        const id = metric => `${source.id}/${metric}`;
        const card = makeCard(ctx, {key: source.id, title: nameOf(ctx, id('last'), source.label), category: 'ping'});
        const answer = () => (ctx.registry.getReading(id('last'))?.failed ? _('no answer') : '');
        const parts = ctx.visible(id('last')) ? [figureWithTrend(ctx, {
            id: id('last'), color: 'ping', caption: answer,
            chart: new PulseChart({history: ctx.history.get(id('last')), floor: PING_FLOOR}),
        })] : [];
        return composed(card, parts, prefs => sourceNote(ctx.registry.getSource(source.id)) || known(
            fill(_('average %s'), textOf(ctx, id('avg'), prefs)),
            fill(_('loss %s'), textOf(ctx, id('loss'), {...prefs, decimals: 0}))));
    });
}

// ---- network and disks: in against out, on the same scale ----

function rateCards(ctx, {key, title, category, above, below, groups}) {
    const ends = [above, below].map(end => (exists(ctx, end.id) ? end : null));
    const shown = ends.filter(Boolean);
    if (!shown.length) // totals hidden: the devices still have a card
        return groups.length ? [makeCard(ctx, {key, title, category, groups})] : [];
    const card = makeCard(ctx, {key, title, category, groups});
    const line = row('rm-pair', {x_expand: true});
    line.layout_manager.homogeneous = true;
    const labels = shown.map(end => {
        const box = row('rm-rate', {x_expand: true});
        const arrow = new St.Icon({style_class: 'rm-rate-arrow', icon_name: end.icon, y_align: Clutter.ActorAlign.CENTER});
        const value = valueLabel('rm-rate-value', {x_align: Clutter.ActorAlign.START});
        for (const child of [arrow, value, label('rm-dim', {text: nameOf(ctx, end.id, end.title)})])
            box.add_child(child);
        line.add_child(box);
        return {...end, arrow, value};
    });
    const chart = new MirrorChart({
        above: ends[0] && ctx.history.get(above.id), below: ends[1] && ctx.history.get(below.id), floor: RATE_FLOOR,
    });
    const peak = prefs => formatReading({value: chart.peak, unit: 'B/s', kind: 'rate'}, prefs);
    return [composed(card, [{
        actor: line,
        refresh(prefs) {
            for (const {id, color, arrow, value} of labels) {
                setText(value, formatReading(ctx.registry.getReading(id), prefs));
                setColor(arrow, prefs.graphColors[color] ?? null);
            }
        },
    }, {
        actor: chart.actor,
        refresh: prefs => chart.refresh(prefs.graphColors[above.color], prefs.graphColors[below.color]),
    }], prefs => fill(_('peak %s'), peak(prefs)))];
}

const networkCards = ctx => rateCards(ctx, {
    key: 'network', title: _('Network'), category: 'network',
    above: {id: 'net/total/rx', title: _('Download'), color: 'download', icon: 'go-down-symbolic'},
    below: {id: 'net/total/tx', title: _('Upload'), color: 'upload', icon: 'go-up-symbolic'},
    groups: groupsOf(ctx, ctx.sources.filter(s => s.category === 'network' && s.id !== 'net/total')),
});

const diskCards = ctx => rateCards(ctx, {
    key: 'disk', title: _('Disks'), category: 'disk',
    above: {id: 'disk/total/read', title: _('Read'), color: 'read', icon: 'go-up-symbolic'},
    below: {id: 'disk/total/write', title: _('Write'), color: 'write', icon: 'go-down-symbolic'},
    groups: groupsOf(ctx, ctx.sources.filter(s => s.id.startsWith('disk/') && s.id !== 'disk/total')),
});

function storageCards(ctx) {
    const sources = ctx.sources.filter(s => s.id.startsWith('fs/') && anyVisible(ctx, s));
    if (!sources.length)
        return [];
    const card = makeCard(ctx, {key: 'storage', title: _('Disk space'), category: 'disk'});
    return [composed(card, sources.map(source => {
        const id = `${source.id}/percent`;
        const line = new MeterLine(nameOf(ctx, id, source.label), ctx.visible(id));
        return {
            actor: line.actor,
            refresh(prefs) {
                const reading = ctx.registry.getReading(id);
                line.refresh({
                    reading, text: textOf(ctx, id, {...prefs, decimals: 0}), color: graphColor(reading, 'disk', prefs),
                    ink: levelInk(reading, prefs), amount: fill(_('%s free'), textOf(ctx, `${source.id}/free`, prefs)),
                });
            },
        };
    }))];
}

/** Every card except the processes, in display order. `fullWidth` cards span both columns. */
export function buildCards(ctx) {
    return [cpuCards, memoryCards, networkCards, gpuCards, sensorCards, pingCards, diskCards, storageCards, batteryCards]
        .flatMap(build => build(ctx));
}
