// Opens the real preferences window and uses its dialogs, checking what gets stored.
// Usage (from inside.sh): gjs -m prefs-dialogs.js <extension dir> <output dir>
import Adw from 'gi://Adw?version=1';
import Gdk from 'gi://Gdk?version=4.0';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';
import System from 'system';

const [extensionPath, out] = ARGV;
const resourceFile = ['/usr/share/gnome-shell', '/usr/local/share/gnome-shell']
    .map(dir => `${dir}/org.gnome.Shell.Extensions.src.gresource`)
    .find(path => GLib.file_test(path, GLib.FileTest.EXISTS));
Gio.resources_register(Gio.Resource.load(resourceFile));
Adw.init();

const wait = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    resolve();
    return GLib.SOURCE_REMOVE;
}));
const shot = name => Gio.DBus.session.call_sync('org.gnome.Shell.Screenshot', '/org/gnome/Shell/Screenshot',
    'org.gnome.Shell.Screenshot', 'Screenshot', new GLib.Variant('(bbs)', [false, false, `${out}/${name}.png`]),
    null, Gio.DBusCallFlags.NONE, 10000, null);

function* widgets(root) {
    yield root;
    for (let child = root.get_first_child(); child; child = child.get_next_sibling())
        yield* widgets(child);
}
const all = (root, Type, accept = () => true) => [...widgets(root)].filter(w => w instanceof Type && accept(w));
function one(root, Type, accept, what) {
    const [found] = all(root, Type, accept);
    if (!found)
        throw new Error(`not found: ${what}`);
    return found;
}

let failures = 0;
function check(name, passed, detail = '') {
    print(`  ${passed ? '✓' : '✗'} prefs: ${name}${passed ? '' : ` ${detail}`}`);
    if (!passed)
        failures++;
}

async function run() {
    const dir = Gio.File.new_for_path(extensionPath);
    const metadata = JSON.parse(new TextDecoder().decode(dir.get_child('metadata.json').load_contents(null)[1]));
    const {default: Preferences} = await import(dir.get_child('prefs.js').get_uri());
    const preferences = new Preferences({...metadata, dir, path: extensionPath});
    const settings = preferences.getSettings();
    const read = key => settings.get_value(key).recursiveUnpack();
    settings.set_string('language', 'en');
    const window = new Adw.PreferencesWindow({title: 'prefs-dialogs'});
    await preferences.fillPreferencesWindow(window);
    window.present();
    await wait(1500);

    const page = name => {
        window.visible_page_name = name;
        return window.visible_page;
    };
    const button = (root, name) => one(root, Gtk.Button, b => b.tooltip_text === name || b.label === name ||
        b.child instanceof Adw.ButtonContent && b.child.label === name, `button ${name}`);
    const entry = (root, title) => one(root, Adw.EntryRow, r => r.title.startsWith(title), `entry ${title}`);
    const dialog = () => window.visible_dialog;
    const respond = async id => {
        dialog().emit('response', id);
        dialog().force_close();
        await wait(700);
    };

    for (const name of ['panel', 'menu', 'colors', 'ping', 'sensors', 'general'])
        check(`page ${name} has content`, all(page(name), Adw.PreferencesRow).length > 1);

    // Ping: add, refuse a bad or repeated address, edit.
    settings.reset('ping-targets');
    settings.set_value('panel-items', new GLib.Variant('aa{sv}', [{id: new GLib.Variant('s', 'cpu/total/usage')}]));
    await wait(700);
    button(page('ping'), 'Add').emit('clicked');
    await wait(700);
    check('add address dialog opens', dialog() instanceof Adw.AlertDialog);
    check('empty address is refused', !dialog().get_response_enabled('save'));
    entry(dialog(), 'Address').text = 'bad address; rm';
    check('invalid address is refused', !dialog().get_response_enabled('save'));
    entry(dialog(), 'Address').text = '127.0.0.1';
    entry(dialog(), 'Name').text = 'Router & <b>home</b>';
    check('valid address is accepted', dialog().get_response_enabled('save'));
    await wait(500);
    shot('dialog-ping');
    await respond('save');
    check('address stored', JSON.stringify(read('ping-targets')) === '[["127.0.0.1","Router & <b>home</b>"]]',
        JSON.stringify(read('ping-targets')));
    one(page('ping'), Adw.ComboRow, r => r.title === 'Show in the top bar', 'ping metric').selected = 2;
    await wait(300);
    check('average shown in the top bar', read('panel-items').some(i => i.id === 'ping/127.0.0.1/avg'));
    button(page('ping'), 'Add').emit('clicked');
    await wait(500);
    entry(dialog(), 'Address').text = '127.0.0.1';
    check('repeated address is refused', !dialog().get_response_enabled('save'));
    await respond('cancel');
    button(page('ping'), 'Edit').emit('clicked');
    await wait(500);
    check('edit shows the current address', entry(dialog(), 'Address').text === '127.0.0.1');
    entry(dialog(), 'Address').text = 'localhost';
    await respond('save');
    check('edited address keeps its place in the top bar', read('ping-targets')[0][0] === 'localhost' &&
        read('panel-items').map(i => i.id).join() === 'cpu/total/usage,ping/localhost/avg', JSON.stringify(read('panel-items')));

    // Top bar: options of an item, then add one by searching.
    await wait(500);
    button(page('panel'), 'Edit').emit('clicked');
    await wait(700);
    const toggle = title => one(dialog(), Adw.SwitchRow, r => r.title === title, title);
    const format = one(dialog(), Adw.ComboRow, r => r.title === 'Format', 'format');
    check('item dialog offers several formats', format.model.get_n_items() >= 3);
    format.selected = [...Array(format.model.get_n_items()).keys()].find(i => format.model.get_string(i) === 'Graph');
    toggle('Color by level').active = false;
    toggle('Show icon').active = false;
    toggle('Show name').active = true;
    const name = entry(dialog(), 'Name');
    name.text = 'A & B';
    name.emit('apply');
    await wait(300);
    shot('dialog-item');
    const item = read('panel-items')[0];
    check('item options stored', item.format === 'graph' && item['level-color'] === false && item['show-icon'] === false &&
        item['show-label'] === true && item.label === 'A & B', JSON.stringify(item));
    dialog().force_close();
    await wait(500);
    button(page('panel'), 'Add').emit('clicked');
    await wait(700);
    one(dialog(), Gtk.SearchEntry, undefined, 'search').text = 'ram';
    await wait(500);
    shot('dialog-add');
    const row = one(dialog(), Adw.ActionRow, r => r.tooltip_text === 'memory/ram/percent', 'RAM row');
    check('search finds RAM', row.visible);
    check('search hides the rest', !one(dialog(), Adw.ActionRow, r => r.tooltip_text === 'cpu/total/usage', 'CPU row').visible);
    row.emit('activated');
    await wait(500);
    check('item added', read('panel-items').at(-1).id === 'memory/ram/percent');

    // Colors, language and reset.
    const [normal] = all(page('colors'), Gtk.ColorDialogButton);
    const blue = new Gdk.RGBA();
    blue.parse('#0000ff');
    normal.rgba = blue;
    await wait(300);
    check('picked color stored', settings.get_string('color-normal') === '#0000ff', settings.get_string('color-normal'));
    settings.set_string('language', 'pt_BR');
    await wait(2000);
    check('language changes in place', window.visible_page_name === 'colors' && window.visible_page.title === 'Cores e alertas',
        window.visible_page.title);
    one(page('general'), Adw.ButtonRow, r => r.title === 'Restaurar padrões', 'reset').emit('activated');
    await wait(500);
    await respond('reset');
    await wait(1500);
    check('defaults restored', !settings.list_keys?.().some(k => k !== 'schema-version' && settings.get_user_value(k)) &&
        read('ping-targets').length === 0 && settings.get_string('color-normal') === '#ffffff');
    window.close();
}

const loop = new GLib.MainLoop(null, false);
run().catch(e => {
    print(`  ✗ prefs: ${e.message}\n${e.stack}`);
    failures++;
}).finally(() => loop.quit());
await loop.runAsync();
System.exit(failures ? 1 : 0);
