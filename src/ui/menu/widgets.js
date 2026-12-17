// Building blocks of the details menu: labels, figures and the card itself.
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';

const {CENTER, START, END} = Clutter.ActorAlign;

export function column(styleClass, props = {}) {
    return new St.BoxLayout({style_class: styleClass, orientation: Clutter.Orientation.VERTICAL, ...props});
}

export function row(styleClass, props = {}) {
    return new St.BoxLayout({style_class: styleClass, ...props});
}

export function label(styleClass, props = {}) {
    const l = new St.Label({style_class: styleClass, y_align: CENTER, ...props});
    l.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return l;
}

/** Number that must never be cut ("…"). */
export function valueLabel(styleClass = '', props = {}) {
    const l = label(`rm-menu-value ${styleClass}`, {x_align: END, ...props});
    l.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    return l;
}

export function setText(l, text) {
    if (l.text !== text)
        l.text = text;
}

/** Set an inline text color only when it changes (each change re-computes the style); null = theme. */
export function setColor(actor, color) {
    if ((actor._rmColor ?? null) === color)
        return;
    actor._rmColor = color;
    actor.set_style(color ? `color: ${color};` : null);
}

/** A big number with its unit and a small line below: what a card says at first sight. */
export class Figure {
    constructor(styleClass = '') {
        this.actor = column(`rm-figure ${styleClass}`, {y_align: CENTER});
        this._number = valueLabel('rm-figure-number', {x_align: START});
        this._caption = label('rm-dim', {x_align: START});
        this.actor.add_child(this._number);
        this.actor.add_child(this._caption);
    }

    refresh(text, caption = '', color = null) {
        setText(this._number, text);
        setColor(this._number, color);
        setText(this._caption, caption);
        this._caption.visible = caption !== '';
    }
}

/** Title line (icon, title, note on the right), body and, last, optional details on click. */
export class Card {
    /**
     * @param {{key: string, title: string, icon?: object, expanded: Set<string>, scrollView: object,
     *          details?: {actor: object, refresh: (prefs: object) => void}|null}} opts
     */
    constructor({key, title, icon = null, expanded, scrollView, details = null}) {
        this._key = key;
        this._expanded = expanded;
        this._details = details;
        this._prefs = null;
        this.actor = column('rm-card', {x_expand: true});

        const header = row('rm-card-header', {x_expand: true});
        if (icon)
            header.add_child(new St.Icon({style_class: 'rm-card-icon', gicon: icon, y_align: CENTER}));
        header.add_child(label('rm-card-title', {text: title}));
        this._note = label('rm-dim', {x_expand: true, x_align: END});
        if (!details) {
            header.add_child(this._note);
            this.actor.add_child(header);
            return;
        }
        this._arrow = new St.Icon({style_class: 'rm-card-arrow', y_align: CENTER});
        header.add_child(this._arrow);
        header.add_child(this._note);
        const button = new St.Button({style_class: 'rm-card-button', child: header, can_focus: true,
            x_expand: true, accessible_name: title});
        button.connect('clicked', () => this._toggle());
        button.connect('key-focus-in', () => ensureActorVisibleInScrollView(scrollView, button));
        this.actor.add_child(button);
        this.actor.add_child(details.actor);
        this._showDetails(expanded.has(key));
    }

    /** Content below the title, always visible. The details stay last. */
    addBody(actor) {
        if (this._details)
            this.actor.insert_child_below(actor, this._details.actor);
        else
            this.actor.add_child(actor);
    }

    _toggle() {
        const open = !this._expanded.has(this._key);
        if (open)
            this._expanded.add(this._key);
        else
            this._expanded.delete(this._key);
        this._showDetails(open);
        if (open && this._prefs)
            this._details.refresh(this._prefs);
    }

    _showDetails(open) {
        this._details.actor.visible = open;
        this._arrow.icon_name = open ? 'pan-up-symbolic' : 'pan-down-symbolic';
    }

    setNote(text) {
        setText(this._note, text);
    }

    refresh(prefs) {
        this._prefs = prefs;
        if (this._details?.actor.visible)
            this._details.refresh(prefs);
    }
}
