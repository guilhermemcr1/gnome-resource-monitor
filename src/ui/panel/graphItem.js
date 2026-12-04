// History graph item (research.md R12). Uses data-model.md History (readingId,
// capacity, samples); scale from PanelItem.max / Reading.scaleMax or autoscale
// (data-model.md PanelItem.format: graph accepts any numeric reading).
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {BaseItem} from './textItem.js';
import {History} from '../../core/history.js';
import {themeColor, scaleFor} from './draw.js';

export class GraphItem extends BaseItem {
    constructor(opts) {
        super(opts);
        this._history = new History(this.item.id);
        this._generation = -1;
        this._reading = null;
        this._area = new St.DrawingArea({style_class: 'rm-graph', y_align: Clutter.ActorAlign.CENTER});
        this._scaleArea(this._area, 40, 16); // .rm-graph
        this._area.connect('repaint', area => this._repaint(area));
        this.actor.add_child(this._area);
    }

    update(_prefs) {
        const r = this._currentReading();
        if (!r)
            return;
        this._reading = r;
        const gen = this._registry.generation;
        if (gen === this._generation)
            return; // settings refresh, not a new sample
        this._generation = gen;
        this._history.push(r.available === false ? null : r.value);
        this._area.queue_repaint();
    }

    _repaint(area) {
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();
        const samples = this._history.samples;
        const scale = scaleFor(this.item, this._reading, this._history.max()) || 1;
        cr.setSourceRGBA(...themeColor(area, 0.15));
        cr.rectangle(0, 0, w, h);
        cr.fill();
        const step = w / Math.max(1, this._history.capacity - 1);
        const x0 = w - (samples.length - 1) * step;
        cr.setSourceRGBA(...themeColor(area, 0.85));
        cr.setLineWidth(1);
        let open = false;
        samples.forEach((v, i) => {
            const x = x0 + i * step;
            if (v === null) {
                if (open)
                    this._close(cr, x - step, h);
                open = false;
                return;
            }
            const y = h - Math.min(1, Math.max(0, v / scale)) * (h - 1);
            if (!open) {
                cr.moveTo(x, h);
                cr.lineTo(x, y);
                this._startX = x;
                open = true;
            } else {
                cr.lineTo(x, y);
            }
        });
        if (open)
            this._close(cr, x0 + (samples.length - 1) * step, h);
        cr.$dispose();
    }

    _close(cr, x, h) {
        cr.lineTo(x, h);
        cr.closePath();
        cr.fill();
    }

    destroy() {
        this._history.clear();
        super.destroy();
    }
}
