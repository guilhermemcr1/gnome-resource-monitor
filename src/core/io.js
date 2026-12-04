// Async, never-throwing file access with an injectable root (for fixtures).
// Only Gio/GLib here: shared by the extension, prefs and gjs tests.
import Gio from 'gi://Gio';
import {byNameNumeric} from './sort.js';

Gio._promisify(Gio.File.prototype, 'load_contents_async', 'load_contents_finish');
Gio._promisify(Gio.File.prototype, 'enumerate_children_async', 'enumerate_children_finish');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async', 'next_files_finish');
Gio._promisify(Gio.FileEnumerator.prototype, 'close_async', 'close_finish');
Gio._promisify(Gio.File.prototype, 'query_info_async', 'query_info_finish');
Gio._promisify(Gio.File.prototype, 'query_filesystem_info_async', 'query_filesystem_info_finish');

const decoder = new TextDecoder();

/**
 * @param {{root?: string}} [opts]
 */
export function createIo({root = '/'} = {}) {
    const prefix = root === '/' || root === '' ? '' : root.replace(/\/+$/, '');
    const file = path => Gio.File.new_for_path(prefix + path);

    return {
        root,

        /** @returns {Promise<string|null>} file contents, or null on any error */
        async readText(path, cancellable = null) {
            try {
                const [bytes] = await file(path).load_contents_async(cancellable);
                return decoder.decode(bytes);
            } catch {
                return null;
            }
        },

        /** @returns {Promise<string[]|null>} sorted entry names, or null on error */
        async listDir(path, cancellable = null) {
            try {
                const en = await file(path).enumerate_children_async('standard::name',
                    Gio.FileQueryInfoFlags.NONE, 0, cancellable);
                const names = [];
                for (;;) {
                    const infos = await en.next_files_async(256, 0, cancellable);
                    if (!infos.length)
                        break;
                    for (const i of infos)
                        names.push(i.get_name());
                }
                en.close_async(0, null).catch(() => {});
                return names.sort(byNameNumeric);
            } catch {
                return null;
            }
        },

        /** @returns {Promise<string|null>} basename of a symlink target, or null */
        async readLinkBasename(path, cancellable = null) {
            try {
                const info = await file(path).query_info_async('standard::symlink-target',
                    Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, 0, cancellable);
                const target = info.get_symlink_target();
                if (!target)
                    return null;
                return target.replace(/\/+$/, '').split('/').pop() || null;
            } catch {
                return null;
            }
        },

        async exists(path, cancellable = null) {
            try {
                await file(path).query_info_async('standard::type',
                    Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, 0, cancellable);
                return true;
            } catch {
                return false;
            }
        },

        /** @returns {Promise<{size:number, free:number, used:number}|null>} */
        async filesystemInfo(path, cancellable = null) {
            try {
                const info = await file(path).query_filesystem_info_async(
                    'filesystem::size,filesystem::free,filesystem::used', 0, cancellable);
                const size = info.get_attribute_uint64('filesystem::size');
                const free = info.get_attribute_uint64('filesystem::free');
                let used = info.get_attribute_uint64('filesystem::used');
                if (!used && size)
                    used = size - free;
                return {size, free, used};
            } catch {
                return null;
            }
        },
    };
}

/** Parse an integer from sysfs text; null when absent/invalid. */
export function toInt(text) {
    if (text === null || text === undefined)
        return null;
    const n = parseInt(String(text).trim(), 10);
    return Number.isFinite(n) ? n : null;
}

/** Run async fn over items with bounded concurrency. */
export async function mapLimit(items, limit, fn) {
    const out = new Array(items.length);
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const i = next++;
            out[i] = await fn(items[i], i);
        }
    };
    await Promise.all(Array.from({length: Math.min(limit, items.length)}, worker));
    return out;
}
