// Compact two-line panel item for `net/<iface>/rxtx`: one icon, upload on top and
// download below in a smaller font (like Astra Monitor). Stable width (FR-029).
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {formatReading, worstCaseText} from '../../core/format.js';
import {BaseItem, measureText} from './textItem.js';
import {panelName} from '../../core/names.js';

export class StackItem extends BaseItem {
    constructor(opts) {
        super(opts);
        this.actor.add_style_class_name('rm-stack-item');
        this._column = new St.BoxLayout({
            style_class: 'rm-stack',
            orientation: Clutter.Orientation.VERTICAL,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._lines = [0, 1].map(() => {
            const label = new St.Label({style_class: 'rm-stack-value', x_align: Clutter.ActorAlign.START});
            this._column.add_child(label);
            return label;
        });
        this.actor.add_child(this._column);
        this._widthKey = null;
    }

    update(prefs) {
        // [upload, download], positionally (a missing one shows as a dash)
        const readings = this._registry.resolve(this.item.id).map(id => this._registry.getReading(id));
        this.wantsVisible = readings.some(r => r && r.available !== false);
        if (!this.wantsVisible)
            return;
        const widthKey = `${prefs.decimals}|${prefs.networkUnit}|${prefs.scale}`;
        if (widthKey !== this._widthKey) {
            const px = measureText(this._lines[0], worstCaseText(readings.find(Boolean), prefs));
            if (px !== null) {
                this._widthKey = widthKey;
                this._column.set_style(`min-width: ${px}px;`);
            }
        }
        this._lines.forEach((label, k) => {
            const text = formatReading(readings[k] ?? null, prefs);
            if (label.text !== text)
                label.text = text;
        });
        if (this._name) {
            const name = panelName(this._registry, this.item);
            if (this._name.text !== name)
                this._name.text = name;
        }
    }
}
