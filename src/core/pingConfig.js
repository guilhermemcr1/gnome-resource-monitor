// The `ping-*` settings: addresses chosen by the user, probe interval and averaging window.
import GLib from 'gi://GLib';
import {validHost} from '../providers/ping/parse.js';

export function readPingConfig(settings) {
    return {
        targets: settings.get_value('ping-targets').deepUnpack()
            .map(([host, name]) => ({host, name: name.trim()}))
            .filter(t => validHost(t.host)),
        interval: settings.get_int('ping-interval'),
        window: settings.get_int('ping-window'),
    };
}

export function writePingTargets(settings, targets) {
    settings.set_value('ping-targets', new GLib.Variant('a(ss)', targets.map(t => [t.host, t.name])));
}
