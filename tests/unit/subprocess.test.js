import GLib from 'gi://GLib';
import {LineProcess} from '../../src/core/subprocess.js';

const sleep = ms => new Promise(r => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    r();
    return GLib.SOURCE_REMOVE;
}));
const alive = pid => GLib.file_test(`/proc/${pid}`, GLib.FileTest.EXISTS);

describe('subprocess', () => {
    it('emits complete lines even across partial writes', async () => {
        const lines = [];
        const p = new LineProcess({onLine: l => lines.push(l)});
        p.start(['sh', '-c', 'printf "a\\nb"; sleep 0.1; printf "c\\n"']);
        await sleep(400);
        expect(lines).toEqual(['a', 'bc']);
        p.destroy();
    });

    it('stop/destroy kills the process, idempotently; restart works', async () => {
        const p = new LineProcess({onLine: () => {}});
        p.start(['sleep', '30']);
        const pid = p.pid;
        expect(alive(pid)).toBe(true);
        p.destroy();
        p.destroy();
        await sleep(200);
        expect(alive(pid)).toBe(false);
        expect(p.running).toBe(false);
        p.start(['sleep', '30']);
        expect(p.running).toBe(true);
        p.stop();
    });

    it('unknown program does not throw', () => {
        const p = new LineProcess({onLine: () => {}});
        expect(p.start(['/nonexistent/program'])).toBe(false);
        expect(p.running).toBe(false);
    });
});
