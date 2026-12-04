// Level bar item (research.md R12). Scale: data-model.md PanelItem.max or Reading.scaleMax.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {BaseItem} from './textItem.js';
import {themeColor, scaleFor, fraction, drawBar} from './draw.js';

export class BarItem extends BaseItem {
    constructor(opts) {
        super(opts);
        this._frac = 0;
        this._area = new St.DrawingArea({style_class: 'rm-bar', y_align: Clutter.ActorAlign.CENTER});
        this._scaleArea(this._area, 6, 16); // .rm-bar
        this._area.connect('repaint', area => this._repaint(area));
        this.actor.add_child(this._area);
    }

    update(_prefs) {
        const r = this._currentReading();
        if (!r)
            return;
        const frac = fraction(r.value, scaleFor(this.item, r));
        if (Math.abs(frac - this._frac) >= 0.005) {
            this._frac = frac;
            this._area.queue_repaint();
        }
    }

    _repaint(area) {
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();
        drawBar(cr, 0, w, h, this._frac, themeColor(area), themeColor(area, 0.25));
        cr.$dispose();
    }
}
