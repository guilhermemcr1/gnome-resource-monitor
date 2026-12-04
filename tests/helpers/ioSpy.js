// Wraps createIo() and records every path touched (contract P2/P5).
import {createIo} from '../../src/core/io.js';

/** opts.overrides: {path: text} answered by readText instead of the fixture. */
export function createIoSpy({overrides = {}, ...opts}) {
    const io = createIo(opts);
    const paths = [];
    const spy = {paths, reset: () => (paths.length = 0)};
    for (const name of ['readText', 'listDir', 'readLinkBasename', 'exists', 'filesystemInfo']) {
        spy[name] = (path, ...rest) => {
            paths.push(path);
            if (name === 'readText' && path in overrides)
                return Promise.resolve(overrides[path]);
            return io[name](path, ...rest);
        };
    }
    spy.root = io.root;
    return spy;
}

export function fixture(name) {
    return `${globalThis.FIXTURES}/${name}`;
}
