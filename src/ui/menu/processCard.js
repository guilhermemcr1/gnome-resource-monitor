// Top 5 processes by CPU and by RAM (FR-013): read-only, menu only. The bar behind each name
// compares it with the first of its list.
import {_} from '../../core/i18n.js';
import {formatBytes, formatNumber, DASH} from '../../core/format.js';
import {RankRow} from './charts.js';
import {column, row, label, valueLabel, setText} from './widgets.js';

const N = 5;
const PROCESSES_READING = 'processes/top';

export function processCard(registry) {
    const actor = row('rm-card rm-pair', {x_expand: true});
    actor.layout_manager.homogeneous = true;
    const list = title => {
        const box = column('rm-process-list', {x_expand: true});
        box.add_child(label('rm-card-title', {text: title}));
        actor.add_child(box);
        return Array.from({length: N}, () => {
            const line = row('rm-rank-text', {x_expand: true});
            const name = label('', {x_expand: true}), value = valueLabel();
            line.add_child(name);
            line.add_child(value);
            const rank = new RankRow(line);
            box.add_child(rank.actor);
            return {rank, name, value};
        });
    };
    const cpu = list(_('Top CPU')), ram = list(_('Top memory'));
    const fill = (rows, entries, {amount, text, color}) => rows.forEach(({rank, name, value}, i) => {
        const p = entries?.[i];
        rank.actor.visible = !!p;
        if (!p)
            return;
        setText(name, p.name);
        setText(value, text(p));
        rank.refresh(amount(p) / (amount(entries[0]) || 1), color); // all 0 before the second sample
    });
    return {
        actor,
        refresh(prefs) {
            const top = registry.getReading(PROCESSES_READING)?.value;
            if (!top) // not read yet: the empty lines hold the space of the list
                return;
            fill(cpu, top.cpu, {
                amount: p => p.cpuPercent ?? 0, color: prefs.graphColors.cpu,
                text: p => (p.cpuPercent === null ? DASH : `${formatNumber(p.cpuPercent, prefs.decimals)}%`),
            });
            fill(ram, top.ram, {
                amount: p => p.rssBytes, color: prefs.graphColors.memory, text: p => formatBytes(p.rssBytes, prefs.decimals),
            });
        },
    };
}
