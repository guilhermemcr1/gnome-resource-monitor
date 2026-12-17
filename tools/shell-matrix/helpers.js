// Evaluated inside the test Shell (org.gnome.Shell.Eval): small helpers for inside.sh.
globalThis.rmTest = (() => {
    const {Clutter, GLib} = imports.gi;
    const uuid = 'gnome-resource-monitor@localhost';
    // the backend is reached through the stage's context in newer versions
    const backend = global.stage.context?.get_backend?.() ?? Clutter.get_default_backend();
    const pointer = backend.get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const time = () => GLib.get_monotonic_time();
    const api = {
        indicator: () => Main.panel.statusArea[uuid],
        move: (x, y) => pointer.notify_absolute_motion(time(), x, y),
        button: (n, pressed) => pointer.notify_button(time(), n, pressed ? Clutter.ButtonState.PRESSED : Clutter.ButtonState.RELEASED),
        prefsWindows: () => global.get_window_actors().map(a => a.meta_window)
            .filter(w => w.get_wm_class() === 'org.gnome.Shell.Extensions'),
        prefsWindow: () => api.prefsWindows()[0],
        notifications: () => Main.messageTray.getSources().flatMap(s => s.notifications.map(n => `${s.title}: ${n.title}`))
            .filter(text => text.startsWith('Resource Monitor')),
        texts: root => [root.text, ...(root.get_children?.() ?? []).flatMap(c => api.texts(c))].filter(Boolean),
        expandAll: () => {
            const details = api.indicator()._details;
            for (const key of ['cpu', 'sensors', 'network', 'disk'])
                details._expanded.add(key);
            for (const s of api.indicator()._ctx.registry.listSources().filter(x => x.category === 'battery'))
                details._expanded.add(s.id);
            details.invalidate();
            return details._cards.length;
        },
    };
    return api;
})();
