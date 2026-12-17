// "General" page: language, interval, units, presets, about and restore defaults
// (FR-016, FR-017, FR-019, FR-022; contracts/gsettings-schema.md).
import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';
import Adw from 'gi://Adw';
import {_, LANGUAGES} from '../core/i18n.js';
import {buildPresetGroup} from './presetGroup.js';
import {buildAboutPage} from './aboutPage.js';
import {bindEnumCombo, comboRow} from './common.js';

export function buildGeneralPage({settings, registry, window, metadata}) {
    const page = new Adw.PreferencesPage({title: _('General'), icon_name: 'preferences-system-symbolic'});

    // ---- interface language ----
    const languageGroup = new Adw.PreferencesGroup({title: _('Language')});
    const language = new Adw.ComboRow({
        title: _('Interface language'),
        subtitle: _('Top bar, menu and preferences of this extension'),
        model: Gtk.StringList.new(LANGUAGES.map(l => l.name ?? _('Automatic (system language)'))),
    });
    const syncLanguage = () => {
        const k = Math.max(0, LANGUAGES.findIndex(l => l.id === settings.get_string('language')));
        if (language.selected !== k)
            language.selected = k;
    };
    syncLanguage();
    language.connect('notify::selected', () => {
        const id = LANGUAGES[language.selected]?.id ?? '';
        if (id !== settings.get_string('language'))
            settings.set_string('language', id);
    });
    const languageId = settings.connect('changed::language', syncLanguage);
    language.connect('destroy', () => settings.disconnect(languageId));
    languageGroup.add(language);
    page.add(languageGroup);

    const updates = new Adw.PreferencesGroup({title: _('Updates')});
    const interval = new Adw.SpinRow({
        title: _('Update interval'),
        subtitle: _('Seconds between readings (1–60)'),
        digits: 1,
        adjustment: new Gtk.Adjustment({lower: 1, upper: 60, step_increment: 0.5, page_increment: 5}),
    });
    settings.bind('update-interval', interval, 'value', Gio.SettingsBindFlags.DEFAULT);
    updates.add(interval);
    page.add(updates);

    const units = new Adw.PreferencesGroup({title: _('Units')});
    const temp = comboRow(_('Temperature'), [_('Celsius (°C)'), _('Fahrenheit (°F)')]);
    bindEnumCombo(settings, 'temperature-unit', temp, ['celsius', 'fahrenheit']);
    const net = comboRow(_('Network speed'), [_('Bytes per second (KB/s)'), _('Bits per second (kb/s)')]);
    bindEnumCombo(settings, 'network-unit', net, ['bytes', 'bits']);
    const decimals = new Adw.SpinRow({
        title: _('Decimal places'),
        adjustment: new Gtk.Adjustment({lower: 0, upper: 2, step_increment: 1}),
    });
    settings.bind('decimal-places', decimals, 'value', Gio.SettingsBindFlags.DEFAULT);
    units.add(temp);
    units.add(net);
    units.add(decimals);
    page.add(units);

    page.add(buildPresetGroup({settings, window, metadata}));

    const about = new Adw.PreferencesGroup({title: _('About')});
    const aboutRow = new Adw.ActionRow({
        title: _('About and diagnostics'),
        subtitle: _('Version, links and what was detected on this computer'),
        activatable: true,
    });
    aboutRow.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
    aboutRow.connect('activated', () => {
        const view = new Adw.ToolbarView({content: buildAboutPage({registry, window, metadata})});
        view.add_top_bar(new Adw.HeaderBar());
        window.push_subpage(new Adw.NavigationPage({title: _('About and diagnostics'), child: view}));
    });
    about.add(aboutRow);
    page.add(about);

    const reset = new Adw.PreferencesGroup();
    const resetRow = new Adw.ButtonRow({title: _('Restore defaults'), css_classes: ['destructive-action']});
    resetRow.connect('activated', () => confirmReset(settings, window));
    reset.add(resetRow);
    page.add(reset);

    return page;
}

function confirmReset(settings, window) {
    const dialog = new Adw.AlertDialog({
        heading: _('Restore defaults?'),
        body: _('Every setting of this extension, including the items in the top bar, sensor names and hidden sensors, goes back to its default value.'),
    });
    dialog.add_response('cancel', _('Cancel'));
    dialog.add_response('reset', _('Restore'));
    dialog.set_response_appearance('reset', Adw.ResponseAppearance.DESTRUCTIVE);
    dialog.set_default_response('cancel');
    dialog.set_close_response('cancel');
    dialog.connect('response', (_d, response) => {
        if (response !== 'reset')
            return;
        // FR-022: every key except the internal schema-version
        for (const key of settings.settings_schema.list_keys()) {
            if (key !== 'schema-version')
                settings.reset(key);
        }
    });
    dialog.present(window);
}
