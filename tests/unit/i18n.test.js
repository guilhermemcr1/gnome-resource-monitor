import GLib from 'gi://GLib';
import {_, ngettext, setLanguage, parseMo} from '../../src/core/i18n.js';
import {createIoSpy, fixture} from '../helpers/ioSpy.js';
import {Registry} from '../../src/core/registry.js';
import {createProviders} from '../../src/providers/index.js';

const REPO = GLib.path_get_dirname(GLib.path_get_dirname(FIXTURES));

/** Compile po/pt_BR.po into <tmp>/locale/pt_BR/LC_MESSAGES like the packed extension. */
function compiledExtensionDir() {
    const dir = GLib.dir_make_tmp('rm-locale-XXXXXX');
    const out = `${dir}/locale/pt_BR/LC_MESSAGES`;
    GLib.mkdir_with_parents(out, 0o755);
    GLib.spawn_command_line_sync(`msgfmt -o ${out}/gnome-resource-monitor.mo ${REPO}/po/pt_BR.po`);
    return dir;
}

describe('interface language', () => {
    it('parses the shipped catalog, including plurals (pt_BR: n > 1)', () => {
        const dir = compiledExtensionDir();
        const bytes = GLib.file_get_contents(`${dir}/locale/pt_BR/LC_MESSAGES/gnome-resource-monitor.mo`)[1];
        const {map, plural} = parseMo(bytes);
        expect(map.get('Frequency')).toBe('Frequência');
        expect(map.get('%d core')).toEqual(['%d núcleo', '%d núcleos']);
        expect([0, 1, 2].map(plural)).toEqual([0, 0, 1]);
        expect(() => parseMo(new Uint8Array(32))).toThrow();
    });

    it('overrides the system language and switches back', async () => {
        const dir = compiledExtensionDir();
        expect(await setLanguage('pt_BR', dir)).toBe(true);
        expect(_('Frequency')).toBe('Frequência');
        expect(ngettext('%d core', '%d cores', 1)).toBe('%d núcleo');
        expect(ngettext('%d core', '%d cores', 16)).toBe('%d núcleos');
        expect(_('no translation for this')).toBe('no translation for this');

        expect(await setLanguage('en', dir)).toBe(true);
        expect(_('Frequency')).toBe('Frequency');
        expect(ngettext('%d core', '%d cores', 16)).toBe('%d cores');

        expect(await setLanguage('xx', dir)).toBe(false); // missing catalog → system language
        await setLanguage('en', ''); // the runner's default (tests/run.js)
    });

    it('rediscovery relabels readings in the new language', async () => {
        const dir = compiledExtensionDir();
        const registry = new Registry({providers: createProviders(createIoSpy({root: fixture('laptop-intel-nvidia/t0')}), {findProgram: () => null})});
        await setLanguage('en', dir);
        await registry.discoverAll({mono: 0, real: 0});
        expect(registry.describe('cpu/total/frequency').label).toBe('Frequency');
        await setLanguage('pt_BR', dir);
        await registry.discoverAll({mono: 1, real: 1});
        expect(registry.describe('cpu/total/frequency').label).toBe('Frequência');
        await setLanguage('en', ''); // the runner's default (tests/run.js)
        registry.destroy();
    });
});
