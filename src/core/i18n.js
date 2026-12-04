// gettext usable from the Shell, prefs and plain gjs (no Shell imports).
// The Shell binds the text domain from metadata.json `gettext-domain`.
//
// Interface language (setting `language`): '' follows the system through gettext; any other
// value overrides it for this extension only. 'en' is the source language (strings as
// written); other languages are read from the extension's own compiled catalog
// (locale/<lang>/LC_MESSAGES/<domain>.mo), loaded asynchronously (constitution II).
import Gio from 'gi://Gio';
import Gettext from 'gettext';

Gio._promisify(Gio.File.prototype, 'load_contents_async', 'load_contents_finish');

export const DOMAIN = 'gnome-resource-monitor';
const domain = Gettext.domain(DOMAIN);

/** Selectable interface languages: '' = system. Names are shown in their own language. */
export const LANGUAGES = [
    {id: '', name: null}, // label translated where shown ("Automatic")
    {id: 'en', name: 'English', decimal: '.'},
    {id: 'pt_BR', name: 'Português (Brasil)', decimal: ','},
];

const ENGLISH = {map: new Map(), plural: n => (n === 1 ? 0 : 1)};
let catalog = null; // null = system gettext
let decimal = null; // null = the system locale's separator (computed once)

/** Decimal separator of the interface language ("1,5" in pt_BR, "1.5" in English). */
export function decimalSeparator() {
    decimal ??= new Intl.NumberFormat().formatToParts(1.5).find(p => p.type === 'decimal')?.value ?? '.';
    return decimal;
}

export const _ = s => (catalog ? catalog.map.get(s) ?? s : domain.gettext(s));
export const ngettext = (s, p, n) => {
    if (!catalog)
        return domain.ngettext(s, p, n);
    const t = catalog.map.get(s);
    return Array.isArray(t) ? t[catalog.plural(n)] ?? (n === 1 ? s : p) : n === 1 ? s : p;
};
export const N_ = s => s;

/**
 * Plural rule from a catalog header. Only the rules of the shipped languages are
 * recognised (no expression evaluation): "n > 1" (pt_BR, fr) and the default "n != 1".
 */
function pluralRule(header) {
    const m = /plural\s*=\s*([^;\n]+)/.exec(header);
    const expr = m ? m[1].replace(/[\s()]/g, '') : '';
    return expr === 'n>1' ? n => (n > 1 ? 1 : 0) : n => (n === 1 ? 0 : 1);
}

/** Parse a GNU .mo file (both byte orders) into {map, plural}. Throws on a bad file. */
export function parseMo(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const magic = view.getUint32(0, true);
    let le;
    if (magic === 0x950412de)
        le = true;
    else if (magic === 0xde120495)
        le = false;
    else
        throw new Error('not a .mo file');
    const u32 = off => view.getUint32(off, le);
    const count = u32(8), origTable = u32(12), transTable = u32(16);
    const decoder = new TextDecoder('utf-8');
    const str = (table, i) => {
        const len = u32(table + i * 8), off = u32(table + i * 8 + 4);
        if (off + len > bytes.byteLength)
            throw new Error('truncated .mo file');
        return decoder.decode(bytes.subarray(off, off + len));
    };
    const map = new Map();
    let header = '';
    for (let i = 0; i < count; i++) {
        const [msgid] = str(origTable, i).split('\0');
        const forms = str(transTable, i).split('\0');
        if (msgid === '') {
            header = forms[0];
            continue;
        }
        if (msgid.includes('\x04'))
            continue; // contexts are not used by this extension
        map.set(msgid, forms.length > 1 ? forms : forms[0]);
    }
    return {map, plural: pluralRule(header)};
}

/**
 * Switch the interface language for this extension's strings.
 * @param {string} lang '' (system), 'en' or a catalog shipped in `${extensionPath}/locale`
 * @param {string} extensionPath
 * @returns {Promise<boolean>} false when the catalog could not be read (system language kept)
 */
export async function setLanguage(lang, extensionPath) {
    decimal = LANGUAGES.find(l => l.id === lang)?.decimal ?? null;
    if (!lang) {
        catalog = null;
        return true;
    }
    if (lang === 'en') {
        catalog = ENGLISH;
        return true;
    }
    try {
        const file = Gio.File.new_for_path(`${extensionPath}/locale/${lang}/LC_MESSAGES/${DOMAIN}.mo`);
        const [bytes] = await file.load_contents_async(null);
        catalog = parseMo(bytes);
        return true;
    } catch (e) {
        logError(e, `resource-monitor: cannot load the "${lang}" translation`);
        catalog = null;
        decimal = null;
        return false;
    }
}
