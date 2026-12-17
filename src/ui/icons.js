// Reading → icon. Own symbolic SVGs in icons/ for what Adwaita lacks.
import Gio from 'gi://Gio';

const themed = name => Gio.ThemedIcon.new(name);
const cache = new Map();

function own(extensionPath, name) {
    const key = `${extensionPath}:${name}`;
    if (!cache.has(key))
        cache.set(key, Gio.FileIcon.new(Gio.File.new_for_path(`${extensionPath}/icons/rm-${name}-symbolic.svg`)));
    return cache.get(key);
}

/** @param {string} id reading id  @param {object|null} desc reading descriptor */
export function iconFor(extensionPath, id, desc) {
    const kind = desc?.kind;
    if (kind === 'temperature' || id === 'sensor/cpu-temp')
        return own(extensionPath, 'temperature');
    if (kind === 'fan_speed' || kind === 'fan_duty' || kind === 'fan_level')
        return own(extensionPath, 'fan');
    if (kind === 'voltage' || kind === 'current' || kind === 'power')
        return own(extensionPath, 'power');
    if (id.startsWith('cpu/'))
        return own(extensionPath, 'cpu');
    if (id.startsWith('memory/'))
        return own(extensionPath, 'memory');
    if (id.startsWith('gpu/'))
        return own(extensionPath, 'gpu');
    if (id.endsWith('/rxtx'))
        return themed('network-transmit-receive-symbolic');
    if (id.startsWith('ping/'))
        return own(extensionPath, 'ping');
    if (id.startsWith('net/'))
        return themed(id.endsWith('/tx') ? 'network-transmit-symbolic' : 'network-receive-symbolic');
    if (id.startsWith('disk/') || id.startsWith('fs/'))
        return themed('drive-harddisk-symbolic');
    if (id.startsWith('battery/'))
        return themed('battery-full-symbolic');
    return own(extensionPath, 'cpu');
}

export function categoryIcon(extensionPath, category) {
    return {
        cpu: own(extensionPath, 'cpu'),
        memory: own(extensionPath, 'memory'),
        disk: themed('drive-harddisk-symbolic'),
        network: themed('network-transmit-receive-symbolic'),
        ping: own(extensionPath, 'ping'),
        gpu: own(extensionPath, 'gpu'),
        sensors: own(extensionPath, 'temperature'),
        battery: themed('battery-full-symbolic'),
        processes: own(extensionPath, 'activity'),
    }[category] ?? own(extensionPath, 'cpu');
}

export function clearIconCache() {
    cache.clear();
}
