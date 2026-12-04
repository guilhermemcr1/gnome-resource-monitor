// Cairo helpers for St.DrawingArea items. Colors always come from the theme.

export function themeColor(actor, alpha = 1) {
    const c = actor.get_theme_node().get_foreground_color();
    return [c.red / 255, c.green / 255, c.blue / 255, (c.alpha / 255) * alpha];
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
