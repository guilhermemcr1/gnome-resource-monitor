// Text panel item: [icon] [name] value — stable width (FR-029), hidden when the
// reading does not exist (FR-023). data-model.md PanelItem.showIcon / PanelItem.showLabel.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {formatReading, worstCaseText} from '../../core/format.js';
import {levelOf, PLAIN_COLOR} from '../../core/levels.js';
import {iconFor} from '../icons.js';
import {panelName} from '../../core/names.js';

/**
 * Natural width (px) of `text` rendered with `label`'s real font and style, or null
 * while the label is not on stage yet (no theme node). Used to reserve a stable width
 * (FR-029) that matches the actual font instead of an em estimate.
 */
export const ICON_SIZE = 14; // keep in sync with .rm-icon in stylesheet.css

export function measureText(label, text) {
    if (!label.get_stage())
        return null;
    const old = label.text;
    label.text = text;
    const [, natural] = label.get_preferred_width(-1);
    label.text = old;
    return Math.ceil(natural);
}

export class BaseItem {
    constructor({item, registry, extensionPath, scale = 1}) {
        this.item = item;
        this._registry = registry;
        this._extensionPath = extensionPath;
        this._scale = scale;
        this.wantsVisible = false;
        this.layoutVersion = 0; // changes whenever the item may need a different width
        this.actor = new St.BoxLayout({style_class: 'rm-item', y_align: Clutter.ActorAlign.CENTER, visible: false});
        const desc = registry.describe(registry.resolve(item.id)[0] ?? item.id);
        if (item.showIcon) {
            this._icon = new St.Icon({style_class: 'rm-icon', gicon: iconFor(extensionPath, item.id, desc),
                y_align: Clutter.ActorAlign.CENTER});
            if (scale !== 1)
                this._icon.set_style(`icon-size: ${Math.round(ICON_SIZE * scale)}px;`);
            this.actor.add_child(this._icon);
        }
        if (item.showLabel) {
            this._name = new St.Label({style_class: 'rm-name', y_align: Clutter.ActorAlign.CENTER,
                text: panelName(registry, item)});
            this.actor.add_child(this._name);
        }
    }

    /** Apply the panel scale to a drawing area whose CSS size is w×h px (stylesheet.css). */
    _scaleArea(area, w, h) {
        if (this._scale !== 1) {
            const props = [w ? `width: ${Math.round(w * this._scale)}px;` : '', `height: ${Math.round(h * this._scale)}px;`];
            area.set_style(props.join(' '));
        }
    }

    /** reading or null when it should not be shown */
    _currentReading() {
        const r = this._registry.getReading(this.item.id);
        this.wantsVisible = !!r && r.available !== false;
        return r;
    }

    /** Color of the reading's level, or null for the theme's own color. */
    _levelColor(reading, prefs) {
        if (!prefs.levelColors || this.item.levelColor === false)
            return null;
        const color = prefs.colors[levelOf(reading, prefs.limits)] ?? null;
        return color === PLAIN_COLOR ? null : color; // readable on a light top bar too
    }

    _setText(label, text) {
        if (label.text === text)
            return;
        // digits have a fixed width (tnum), so only a different length can change the size
        if (label.text?.length !== text.length)
            this.layoutVersion++;
        label.text = text;
    }

    _updateName() {
        if (this._name)
            this._setText(this._name, panelName(this._registry, this.item));
    }

    update(_prefs) {}

    destroy() {
        this.actor.destroy();
        this.actor = null;
        this._registry = null;
    }
}

export class TextItem extends BaseItem {
    constructor(opts) {
        super(opts);
        // Value starts right after the icon; the reserved slack goes after the number,
        // so the icon never looks detached from its value.
        this._value = new St.Label({style_class: 'rm-value', x_align: Clutter.ActorAlign.START,
            x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._bin = new St.Bin({child: this._value, x_align: Clutter.ActorAlign.START,
            y_align: Clutter.ActorAlign.CENTER});
        this.actor.add_child(this._bin);
        this._color = null;
        this._widthKey = null;
    }

    update(prefs) {
        const r = this._currentReading();
        if (!r)
            return;
        const widthKey = `${prefs.decimals}|${prefs.temperatureUnit}|${prefs.networkUnit}|${r.unit}|${prefs.scale}|${prefs.compact}`;
        if (widthKey !== this._widthKey) {
            const px = measureText(this._value, worstCaseText(r, prefs));
            if (px !== null) {
                this._widthKey = widthKey;
                this._bin.set_style(`min-width: ${px}px;`);
                this.layoutVersion++;
            }
        }
        this._setText(this._value, formatReading(r, prefs));
        const color = this._levelColor(r, prefs);
        if (color !== this._color) {
            this._color = color;
            this._value.set_style(color ? `color: ${color};` : null);
        }
        this._updateName();
    }
}
