// Cairo helpers for St.DrawingArea widgets. Colors come from the theme or the settings.
import {parseColor} from '../../core/levels.js';

export function themeColor(actor, alpha = 1) {
    const c = actor.get_theme_node().get_foreground_color();
    return [c.red / 255, c.green / 255, c.blue / 255, (c.alpha / 255) * alpha];
}

/** '#rrggbb' → Cairo color, or the theme's text color when there is none. */
export function paintColor(actor, color, alpha = 1) {
    return color ? [...parseColor(color), alpha] : themeColor(actor, alpha);
}

/** Scale for a reading: item max > reading scaleMax > fallback (autoscale). */
export function scaleFor(item, reading, fallback = 0) {
    if (item.max > 0)
        return item.max;
    if (reading?.scaleMax > 0)
        return reading.scaleMax;
    return fallback;
}

export function fraction(value, scale) {
    if (value === null || value === undefined || !(scale > 0))
        return 0;
    return Math.min(1, Math.max(0, value / scale));
}

/** Vertical level bar filled from the bottom, with a faint track. */
export function drawBar(cr, x, w, h, frac, fg, track) {
    cr.setSourceRGBA(...track);
    cr.rectangle(x, 0, w, h);
    cr.fill();
    const fh = Math.round(h * frac);
    if (fh > 0) {
        cr.setSourceRGBA(...fg);
        cr.rectangle(x, h - fh, w, fh);
        cr.fill();
    }
}

/** Consecutive samples with a value as [x, y] points; a gap in the data starts a new run. */
function runs(samples, capacity, w, h, scale, pad) {
    const step = w / Math.max(1, capacity - 1);
    const x0 = w - (samples.length - 1) * step;
    const out = [];
    let run = null;
    samples.forEach((v, i) => {
        if (!Number.isFinite(v)) {
            run = null;
            return;
        }
        if (!run)
            out.push(run = []);
        run.push([x0 + i * step, h - pad - fraction(v, scale) * (h - 2 * pad)]);
    });
    return out;
}

/** History line with an optional translucent area below it, newest sample on the right. */
export function drawSeries(cr, w, h, history, scale, {stroke, fill, lineWidth = 1.5}) {
    cr.setLineWidth(lineWidth);
    for (const points of runs(history.samples, history.capacity, w, h, scale, lineWidth / 2)) {
        if (points.length === 1)
            points.unshift([points[0][0] - 1, points[0][1]]); // a lone sample is still visible
        const path = () => points.forEach(([x, y], i) => (i ? cr.lineTo(x, y) : cr.moveTo(x, y)));
        if (fill) {
            path();
            cr.lineTo(points.at(-1)[0], h);
            cr.lineTo(points[0][0], h);
            cr.closePath();
            cr.setSourceRGBA(...fill);
            cr.fill();
        }
        path();
        cr.setSourceRGBA(...stroke);
        cr.stroke();
    }
}
