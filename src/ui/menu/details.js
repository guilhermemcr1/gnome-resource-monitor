// Expandable part of a card: every other reading of its sources, as name · value rows.
// Shows Source.state: "sleeping" for suspended GPUs, stateReason when unsupported.
import {_} from '../../core/i18n.js';
import {formatReading} from '../../core/format.js';
import {column, row, label, valueLabel, setText} from './widgets.js';

/** Text for a source that has no values right now, or ''. */
export function sourceNote(source) {
    switch (source?.state) {
    case 'sleeping':
        return _('sleeping');
    case 'unsupported':
        return source.stateReason ?? _('not supported');
    case 'gone':
        return _('unavailable');
    default:
        return '';
    }
}

/** Two opposite rates of one device ("↓ 14 KB/s  ↑ 9 KB/s"), or null. */
function ratePair(readings) {
    const find = suffix => readings.find(d => d.id.endsWith(suffix));
    const pair = [['↓', find('/rx') ?? find('/read')], ['↑', find('/tx') ?? find('/write')]];
    return pair.every(([, d]) => d) ? pair : null;
}

export class Details {
    /** @param {{registry: object, groups: {source: object, readings: object[]}[], titles?: boolean}} opts */
    constructor({registry, groups, titles = false}) {
        this._registry = registry;
        this._rows = []; // {value, text: prefs => string}
        this.actor = column('rm-details', {x_expand: true});
        for (const {source, readings} of groups) {
            const pair = ratePair(readings);
            if (pair)
                this._addRow(source.label, prefs => this._pairText(source.id, pair, prefs));
            else if (titles)
                this._addRow(source.label, () => sourceNote(registry.getSource(source.id)), 'rm-menu-source');
            for (const d of readings) {
                if (pair?.some(([, p]) => p === d))
                    continue;
                const name = pair ? `${source.label} · ${registry.getDisplayName(d.id)}` : registry.getDisplayName(d.id);
                this._addRow(name, prefs => formatReading(registry.getReading(d.id), prefs));
            }
        }
    }

    _pairText(sourceId, pair, prefs) {
        return sourceNote(this._registry.getSource(sourceId)) ||
            pair.map(([arrow, d]) => `${arrow} ${formatReading(this._registry.getReading(d.id), prefs)}`).join('   ');
    }

    _addRow(name, text, styleClass = '') {
        const line = row(`rm-menu-row ${styleClass}`, {x_expand: true});
        line.add_child(label('', {text: name, x_expand: true}));
        const value = valueLabel();
        line.add_child(value);
        this.actor.add_child(line);
        this._rows.push({value, text});
    }

    refresh(prefs) {
        for (const {value, text} of this._rows)
            setText(value, text(prefs));
    }
}
