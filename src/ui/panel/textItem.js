// Text panel item: [icon] [name] value — stable width (FR-029), hidden when the
// reading does not exist (FR-023). data-model.md PanelItem.showIcon / PanelItem.showLabel.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {formatReading, worstCaseText} from '../../core/format.js';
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
        this._text = null;
        this._widthKey = null;
    }

    update(prefs) {
        const r = this._currentReading();
        if (!r)
            return;
        const widthKey = `${prefs.decimals}|${prefs.temperatureUnit}|${prefs.networkUnit}|${r.unit}|${prefs.scale}`;
        if (widthKey !== this._widthKey) {
            const px = measureText(this._value, worstCaseText(r, prefs));
            if (px !== null) {
                this._widthKey = widthKey;
                this._bin.set_style(`min-width: ${px}px;`);
            }
        }
        const text = formatReading(r, prefs);
        if (text !== this._text) {
            this._text = text;
            this._value.text = text;
        }
        if (this._name) {
            const name = panelName(this._registry, this.item);
            if (this._name.text !== name)
                this._name.text = name;
        }
    }
}
