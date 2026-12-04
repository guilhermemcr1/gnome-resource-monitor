// Minimal test runner for GJS. Usage: gjs -m tests/run.js [filter]
// Discovers tests/unit/*.test.js and tests/providers/*.test.js.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';

const suites = [];
let current = null;

globalThis.describe = (name, fn) => {
    const suite = {name, tests: []};
    const prev = current;
    current = suite;
    fn();
    current = prev;
    suites.push(suite);
};

globalThis.it = (name, fn) => {
    if (!current)
        throw new Error('it() outside describe()');
    current.tests.push({name, fn});
};

function fmt(v) {
    try {
        return JSON.stringify(v);
    } catch {
        return String(v);
    }
}

function deepEqual(a, b) {
    if (Object.is(a, b))
        return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null)
        return false;
    if (Array.isArray(a) !== Array.isArray(b))
        return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length)
        return false;
    return ka.every(k => deepEqual(a[k], b[k]));
}

globalThis.expect = actual => {
    const fail = msg => {
        throw new Error(msg);
    };
    const api = {
        toBe: exp => Object.is(actual, exp) || fail(`expected ${fmt(actual)} to be ${fmt(exp)}`),
        toEqual: exp => deepEqual(actual, exp) || fail(`expected ${fmt(actual)} to equal ${fmt(exp)}`),
        toBeNull: () => actual === null || fail(`expected ${fmt(actual)} to be null`),
        toBeTruthy: () => !!actual || fail(`expected ${fmt(actual)} to be truthy`),
        toBeFalsy: () => !actual || fail(`expected ${fmt(actual)} to be falsy`),
        toBeCloseTo: (exp, eps = 0.01) => Math.abs(actual - exp) <= eps ||
            fail(`expected ${fmt(actual)} to be close to ${fmt(exp)} (±${eps})`),
        toBeGreaterThan: exp => actual > exp || fail(`expected ${fmt(actual)} > ${fmt(exp)}`),
        toBeLessThan: exp => actual < exp || fail(`expected ${fmt(actual)} < ${fmt(exp)}`),
        toContain: exp => (actual?.includes?.(exp)) || fail(`expected ${fmt(actual)} to contain ${fmt(exp)}`),
        toThrow: () => {
            try {
                actual();
            } catch {
                return true;
            }
            return fail('expected function to throw');
        },
    };
    api.not = {
        toBe: exp => !Object.is(actual, exp) || fail(`expected ${fmt(actual)} not to be ${fmt(exp)}`),
        toEqual: exp => !deepEqual(actual, exp) || fail(`expected ${fmt(actual)} not to equal ${fmt(exp)}`),
        toContain: exp => !(actual?.includes?.(exp)) || fail(`expected ${fmt(actual)} not to contain ${fmt(exp)}`),
        toBeNull: () => actual !== null || fail('expected value not to be null'),
    };
    return api;
};

const testsDir = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
globalThis.FIXTURES = GLib.build_filenamev([testsDir, 'fixtures']);
// Fixed interface language, so results do not depend on the machine's locale.
await (await import('../src/core/i18n.js')).setLanguage('en', '');

function listTests(sub) {
    const dir = Gio.File.new_for_path(GLib.build_filenamev([testsDir, sub]));
    const out = [];
    let en;
    try {
        en = dir.enumerate_children('standard::name', 0, null);
    } catch {
        return out;
    }
    let info;
    while ((info = en.next_file(null)))
        if (info.get_name().endsWith('.test.js'))
            out.push(GLib.build_filenamev([testsDir, sub, info.get_name()]));
    return out.sort();
}

const filter = ARGV[0] ?? '';
const files = [...listTests('unit'), ...listTests('providers')].filter(f => f.includes(filter));
for (const f of files)
    await import(`file://${f}`);

let passed = 0, failed = 0;
for (const suite of suites) {
    for (const t of suite.tests) {
        try {
            await t.fn();
            passed++;
        } catch (e) {
            failed++;
            print(`✗ ${suite.name} › ${t.name}\n    ${e.message}`);
            if (e.stack && !e.message.startsWith('expected'))
                print(e.stack.split('\n').slice(0, 4).map(l => `      ${l}`).join('\n'));
        }
    }
}
print(`\n${passed} passed, ${failed} failed (${files.length} files)`);
if (failed > 0)
    System.exit(1);
