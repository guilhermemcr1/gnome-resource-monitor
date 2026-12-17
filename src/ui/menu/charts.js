// The charts of the details menu, each one shaped by what its data has to answer:
// TrendChart (how it has been), HeatStrip (one thin line per core), MirrorChart (in against
// out on the same scale), PulseChart (one bar per sample, failed ones stand out), Meter (how
// much of a limit) and RankRow (who uses the most).
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {themeColor, paintColor, fraction, drawSeries} from '../panel/draw.js';

const GRID_ALPHA = 0.14;
const MARK_ALPHA = 0.7;
const GLIDE_MS = 250;
const GLIDE_MIN = 0.01; // a smaller change is not worth an animation

/** Drawing area that runs `draw(cr, width, height)` on each repaint. */
class Chart {
    constructor(styleClass, props = {}) {
        this.actor = new St.DrawingArea({style_class: styleClass, x_expand: true, ...props});
        this.actor.connect('repaint', area => {
            const cr = area.get_context();
            this._draw(cr, ...area.get_surface_size());
            cr.$dispose();
        });
    }

    _theme(alpha) {
        return themeColor(this.actor, alpha);
    }

    _paint(color, alpha = 1) {
        return paintColor(this.actor, color, alpha);
    }

    _rule(cr, w, y) {
        cr.setSourceRGBA(...this._theme(GRID_ALPHA));
        cr.rectangle(0, Math.round(y), w, 1);
        cr.fill();
    }
}

/** A level from 0 to 1 that glides to its new value, repainting `actor` on the way. */
class Level {
    constructor(actor) {
        this._actor = actor;
        this._adjustment = new St.Adjustment({actor, upper: 1});
        const id = this._adjustment.connect('notify::value', () => actor.queue_repaint());
        actor.connect('destroy', () => this._adjustment.disconnect(id)); // the adjustment outlives the actor
        this._target = 0;
    }

    get value() {
        return this._adjustment.value;
    }

    moveTo(target) {
        if (target === this._target)
            return;
        const glide = this._actor.mapped && Math.abs(target - this._target) >= GLIDE_MIN;
        this._target = target;
        this._adjustment.remove_transition('value');
        if (glide)
            this._adjustment.ease(target, {duration: GLIDE_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        else
            this._adjustment.value = target;
    }
}

/** History over a fixed or automatic scale; one series gets an area, several only lines. */
export class TrendChart extends Chart {
    /** @param {{histories: object[], styleClass?: string, scale?: number, floor?: number}} opts
     *  scale 0 = automatic, never below `floor` (keeps background noise flat) */
    constructor({histories, styleClass = 'rm-trend', scale = 100, floor = 0}) {
        super(styleClass);
        this._histories = histories;
        this._scale = scale;
        this._floor = floor;
        this._colors = [];
    }

    refresh(...colors) {
        this._colors = colors;
        this.actor.queue_repaint();
    }

    _draw(cr, w, h) {
        for (const part of [0, 0.5, 1])
            this._rule(cr, w, part * (h - 1));
        const scale = this._scale || Math.max(this._floor, ...this._histories.map(x => x.max())) || 1;
        this._histories.forEach((history, i) => {
            drawSeries(cr, w, h, history, scale, {
                stroke: this._paint(this._colors[i]), lineWidth: 2,
                fill: this._histories.length === 1 ? this._paint(this._colors[i], 0.16) : null,
            });
        });
    }
}

/** One cell per sample: the stronger the color, the higher the value. */
export class HeatStrip extends Chart {
    constructor({history, scale = 100}) {
        super('rm-heat', {y_align: Clutter.ActorAlign.CENTER});
        this._history = history;
        this._scale = scale;
        this._color = null;
    }

    refresh(color) {
        this._color = color;
        this.actor.queue_repaint();
    }

    _draw(cr, w, h) {
        const {samples, capacity} = this._history;
        cr.setSourceRGBA(...this._theme(0.07));
        cr.rectangle(0, 0, w, h);
        cr.fill();
        const step = w / capacity;
        const [r, g, b] = this._paint(this._color);
        samples.forEach((value, i) => {
            if (!Number.isFinite(value))
                return;
            const x = Math.round((capacity - samples.length + i) * step);
            const next = Math.round((capacity - samples.length + i + 1) * step);
            cr.setSourceRGBA(r, g, b, 0.14 + 0.86 * fraction(value, this._scale));
            cr.rectangle(x, 0, next - x, h);
            cr.fill();
        });
    }
}

/** Two opposite rates around one line, on the same scale: in above, out below. */
export class MirrorChart extends Chart {
    constructor({above, below, floor = 0}) {
        super('rm-mirror');
        this._above = above;
        this._below = below;
        this._floor = floor;
        this._colors = [];
    }

    /** Highest value shown, so the reader knows what the full height means. */
    get peak() {
        return Math.max(this._above?.max() ?? 0, this._below?.max() ?? 0);
    }

    refresh(above, below) {
        this._colors = [above, below];
        this.actor.queue_repaint();
    }

    _draw(cr, w, h) {
        const scale = Math.max(this._floor, this.peak) || 1;
        const half = Math.floor(h / 2);
        const series = (history, color) => history && drawSeries(cr, w, half, history, scale, {
            stroke: this._paint(color), fill: this._paint(color, 0.22),
        });
        series(this._above, this._colors[0]);
        cr.save();
        cr.translate(0, h);
        cr.scale(1, -1);
        series(this._below, this._colors[1]);
        cr.restore();
        this._rule(cr, w, half);
    }
}

/** One bar per sample; a failed one (no answer) takes the whole height. */
export class PulseChart extends Chart {
    constructor({history, floor = 0}) {
        super('rm-trend');
        this._history = history;
        this._floor = floor;
        this._colors = [];
    }

    refresh(color, failedColor) {
        this._colors = [color, failedColor];
        this.actor.queue_repaint();
    }

    _draw(cr, w, h) {
        const {samples, capacity} = this._history;
        const scale = Math.max(this._floor, this._history.max()) || 1;
        const step = w / capacity;
        const width = Math.max(1, Math.floor(step) - 2); // 2 px of air between bars
        this._rule(cr, w, h - 1);
        samples.forEach((value, i) => {
            if (value === null)
                return;
            const failed = Number.isNaN(value);
            const height = failed ? h : Math.max(2, Math.round(fraction(value, scale) * h));
            cr.setSourceRGBA(...this._paint(this._colors[failed ? 1 : 0]));
            cr.rectangle(Math.round((capacity - samples.length + i) * step), h - height, width, height);
            cr.fill();
        });
    }
}

/** Horizontal level bar, with an optional mark where the limit is. */
export class Meter extends Chart {
    constructor(props = {}) {
        super('rm-meter', {y_align: Clutter.ActorAlign.CENTER, ...props});
        this._level = new Level(this.actor);
        this._color = null;
        this._mark = 0;
    }

    /** @param {{min?: number, max?: number, mark?: number|null}} range */
    refresh(value, color, {min = 0, max = 100, mark = null} = {}) {
        const part = v => (Number.isFinite(v) ? fraction(v - min, max - min) : 0);
        const markPart = mark === null ? 0 : part(mark);
        if (color !== this._color || markPart !== this._mark)
            this.actor.queue_repaint();
        this._color = color;
        this._mark = markPart;
        this._level.moveTo(part(value));
    }

    _draw(cr, w, h) {
        const part = this._level.value, color = this._color, mark = this._mark;
        const pill = (width, paint) => {
            const r = h / 2;
            cr.newSubPath();
            cr.arc(r, r, r, Math.PI / 2, 3 * Math.PI / 2);
            cr.arc(Math.max(r, width - r), r, r, -Math.PI / 2, Math.PI / 2);
            cr.closePath();
            cr.setSourceRGBA(...paint);
            cr.fill();
        };
        pill(w, this._paint(color, 0.22));
        if (part > 0)
            pill(w * part, this._paint(color));
        if (mark > 0 && mark < 1) {
            cr.setSourceRGBA(...this._theme(MARK_ALPHA));
            cr.rectangle(Math.round(w * mark), 0, 2, h);
            cr.fill();
        }
    }
}

/** A line of a ranking: the bar behind the text is its share of the first place. */
export class RankRow extends Chart {
    /** @param {object} content actor drawn over the bar */
    constructor(content) {
        super('rm-rank-bar');
        this._color = null;
        const bar = this.actor;
        this._level = new Level(bar);
        bar.y_expand = true;
        this.actor = new St.Widget({style_class: 'rm-rank', layout_manager: new Clutter.BinLayout(),
            x_expand: true, y_expand: false});
        this.actor.add_child(bar);
        this.actor.add_child(content);
        this._bar = bar;
    }

    refresh(part, color) {
        if (color !== this._color)
            this._bar.queue_repaint();
        this._color = color;
        this._level.moveTo(part);
    }

    _draw(cr, w, h) {
        const part = this._level.value;
        if (!(part > 0))
            return;
        cr.setSourceRGBA(...paintColor(this._bar, this._color, 0.3));
        cr.rectangle(0, 0, Math.max(2, w * part), h);
        cr.fill();
    }
}
