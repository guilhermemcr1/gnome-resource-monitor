// History graph item (research.md R12), drawn from the shared HistoryStore; scale from
// PanelItem.max / Reading.scaleMax or autoscale.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {BaseItem} from './textItem.js';
import {themeColor, paintColor, scaleFor, drawSeries} from './draw.js';

export class GraphItem extends BaseItem {
    constructor(opts) {
        super(opts);
        this._history = opts.history.get(this.item.id);
        this._generation = -1;
        this._reading = null;
        this._color = null;
        this._area = new St.DrawingArea({style_class: 'rm-graph', y_align: Clutter.ActorAlign.CENTER});
        this._scaleArea(this._area, 40, 16); // .rm-graph
        this._area.connect('repaint', area => this._repaint(area));
        this.actor.add_child(this._area);
    }

    update(prefs) {
        const r = this._currentReading();
        if (!r)
            return;
        const color = this._levelColor(r, prefs);
        const {generation} = this._registry;
        if (generation === this._generation && color === this._color)
            return; // neither a new sample nor a new color
        this._reading = r;
        this._generation = generation;
        this._color = color;
        this._area.queue_repaint();
    }

    _repaint(area) {
        const cr = area.get_context();
        const [w, h] = area.get_surface_size();
        cr.setSourceRGBA(...themeColor(area, 0.12));
        cr.rectangle(0, 0, w, h);
        cr.fill();
        drawSeries(cr, w, h, this._history, scaleFor(this.item, this._reading, this._history.max()) || 1, {
            stroke: paintColor(area, this._color), fill: paintColor(area, this._color, 0.45), lineWidth: 1,
        });
        cr.$dispose();
    }
}
