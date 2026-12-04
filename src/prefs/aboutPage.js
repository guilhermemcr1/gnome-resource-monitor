// "About" page: project name, version, author and links, followed by the diagnostics of
// this computer: which data sources were detected, whether they answer, and which
// optional tools/modules are present (src/core/diagnostics.js).
import Gtk from 'gi://Gtk';
import GLib from 'gi://GLib';
import Adw from 'gi://Adw';
import {_} from '../core/i18n.js';
import {createIo} from '../core/io.js';
import {diagnose, OK, WARN, MISSING} from '../core/diagnostics.js';
import {clearGroup, iconButton} from './common.js';

const ICONS = {
    [OK]: ['object-select-symbolic', 'success', () => _('Working')],
    [WARN]: ['dialog-warning-symbolic', 'warning', () => _('Partial')],
    [MISSING]: ['dialog-error-symbolic', 'error', () => _('Unavailable')],
    info: ['dialog-information-symbolic', 'dim-label', () => _('Information')],
};

const AUTHOR = 'Guilherme Galarça';
const LICENSE = 'GPL-2.0-or-later';

function openUri(window, uri) {
    new Gtk.UriLauncher({uri}).launch(window, null, (launcher, res) => {
        try {
            launcher.launch_finish(res);
        } catch (e) {
            logError(e, `resource-monitor: cannot open ${uri}`);
        }
    });
}

function linkRow(window, title, subtitle, uri) {
    const row = new Adw.ActionRow({title, subtitle, use_markup: false, activatable: true, tooltip_text: uri});
    row.add_suffix(new Gtk.Image({icon_name: 'adw-external-link-symbolic'}));
    row.connect('activated', () => openUri(window, uri));
    return row;
}

/** Header and links: name, version, description, author, repository, issues, license. */
function aboutGroups(page, {window, metadata}) {
    const repo = (metadata?.url ?? '').replace(/\/+$/, '');
    const owner = /^https:\/\/github\.com\/([^/]+)/.exec(repo)?.[1];

    const header = new Adw.PreferencesGroup();
    const box = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 6, margin_top: 6, margin_bottom: 6});
    box.append(new Gtk.Image({icon_name: 'rm-activity-symbolic', pixel_size: 64, css_classes: ['accent']}));
    box.append(new Gtk.Label({label: metadata?.name ?? 'Resource Monitor', css_classes: ['title-1']}));
    box.append(new Gtk.Label({
        label: _('Version %s').replace('%s', metadata?.['version-name'] ?? '?'),
        css_classes: ['dim-label'],
    }));
    box.append(new Gtk.Label({
        label: _('CPU, memory, disks, network, GPU, sensors, fans and battery in the top bar, read directly from the kernel.'),
        wrap: true, justify: Gtk.Justification.CENTER, margin_top: 6,
    }));
    header.add(box);
    page.add(header);

    const links = new Adw.PreferencesGroup();
    links.add(owner
        ? linkRow(window, _('Author'), AUTHOR, `https://github.com/${owner}`)
        : new Adw.ActionRow({title: _('Author'), subtitle: AUTHOR}));
    if (repo) {
        links.add(linkRow(window, _('Source code'), repo.replace(/^https:\/\//, ''), repo));
        links.add(linkRow(window, _('Report a problem'), _('Issues on the repository'), `${repo}/issues`));
    }
    links.add(new Adw.ActionRow({title: _('License'), subtitle: LICENSE, subtitle_selectable: true}));
    page.add(links);
}

function statusRow(c) {
    const subtitle = c.hint ? `${c.detail}\n${c.hint}` : c.detail;
    const row = new Adw.ActionRow({title: c.title, subtitle, use_markup: false, subtitle_selectable: true});
    const [icon, cls, label] = ICONS[c.status] ?? ICONS.info;
    row.add_prefix(new Gtk.Image({icon_name: icon, css_classes: [cls], tooltip_text: label()}));
    return row;
}

export function buildAboutPage({registry, window, metadata}) {
    const page = new Adw.PreferencesPage({title: _('About'), icon_name: 'help-about-symbolic', name: 'about'});
    aboutGroups(page, {window, metadata});

    const sources = new Adw.PreferencesGroup({
        title: _('Data sources on this computer'),
        description: _('The extension reads the data directly from the kernel (/proc and /sys) and needs no extra program. This is what was detected and whether it is answering.'),
    });
    const refresh = iconButton('view-refresh-symbolic', _('Check again'), () => run(true));
    sources.set_header_suffix(refresh);
    const tools = new Adw.PreferencesGroup({
        title: _('Optional programs and modules'),
        description: _('Only needed for specific hardware.'),
    });
    page.add(sources);
    page.add(tools);
    const rows = {sources: [], tools: []};
    const groups = {sources, tools};

    let running = false;
    async function run(rediscover) {
        if (running)
            return;
        running = true;
        refresh.sensitive = false;
        clearGroup(sources, rows.sources);
        clearGroup(tools, rows.tools);
        const waiting = new Adw.ActionRow({title: _('Checking…')});
        waiting.add_prefix(new Adw.Spinner());
        sources.add(waiting);
        rows.sources.push(waiting);
        try {
            if (rediscover)
                await registry.discoverAll();
            const t = GLib.get_monotonic_time();
            const checks = await diagnose({
                registry,
                io: createIo({root: '/'}),
                findProgram: name => GLib.find_program_in_path(name),
                now: {mono: t, real: GLib.get_real_time()},
            });
            clearGroup(sources, rows.sources);
            for (const c of checks) {
                const row = statusRow(c);
                groups[c.group].add(row);
                rows[c.group].push(row);
            }
        } catch (e) {
            logError(e, 'resource-monitor: diagnostics failed');
            waiting.title = _('The check failed; see the system log.');
        } finally {
            running = false;
            refresh.sensitive = true;
        }
    }

    run(false);
    return page;
}
