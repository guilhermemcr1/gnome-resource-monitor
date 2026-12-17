// Per-core CPU usage (`cpu/cores/usage`). Format `bar`/`graph`: one compact widget
// with N thin bars; format `text`: values written out, up to 8 cores (research.md R12).
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {BaseItem} from './textItem.js';
import {formatReading} from '../../core/format.js';
import {themeColor, paintColor, drawBar} from './draw.js';

const BAR_W = 3, GAP = 1, MAX_TEXT_CORES = 8;

export class CoresItem extends BaseItem {
    constructor(opts) {
        super(opts);
        this._values = [];
        this._colors = [];
        this._asText = this.item.format === 'text';
        if (this._asText) {
            this._label = new St.Label({style_class: 'rm-value', y_align: Clutter.ActorAlign.CENTER});
            this.actor.add_child(this._label);
        } else {
            this._area = new St.DrawingArea({style_class: 'rm-cores', y_align: Clutter.ActorAlign.CENTER});
            this._scaleArea(this._area, 0, 16); // .rm-cores (width follows the core count)
            this._area.connect('repaint', area => this._repaint(area));
            this.actor.add_child(this._area);
        }
    }

    _currentReading() {
        const rs = this._registry.getReadings(this.item.id);
        this.wantsVisible = rs.length > 0;
        return rs;
    }

    update(prefs) {
        const rs = this._currentReading();
        if (!rs.length)
            return;
        if (this._asText) {
            const shown = rs.slice(0, MAX_TEXT_CORES).map(r => formatReading(r, {...prefs, decimals: 0}));
            const text = shown.join(' ') + (rs.length > MAX_TEXT_CORES ? ' …' : '');
            this._setText(this._label, text);
            return;
        }
        const values = rs.map(r => (r.available === false ? null : r.value));
        const colors = rs.map(r => this._levelColor(r, prefs)); // each core has its own level
        if (values.length !== this._values.length) {
            this._area.set_width(values.length * (BAR_W + GAP) - GAP);
            this.layoutVersion++;
        }
        if (values.some((v, i) => v !== this._values[i] || colors[i] !== this._colors[i])) {
            this._values = values;
            this._colors = colors;
            this._area.queue_repaint();
        }
    }

    _repaint(area) {
        const cr = area.get_context();
        const [, h] = area.get_surface_size();
        const track = themeColor(area, 0.25);
        this._values.forEach((v, i) => {
            drawBar(cr, i * (BAR_W + GAP), BAR_W, h, Math.min(1, Math.max(0, (v ?? 0) / 100)),
                paintColor(area, this._colors[i]), track);
        });
        cr.$dispose();
    }
}
