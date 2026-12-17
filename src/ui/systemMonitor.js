// Opens the system monitor app installed on this computer, if there is one.
import Shell from 'gi://Shell';

const APPS = [
    'org.gnome.SystemMonitor.desktop',
    'gnome-system-monitor.desktop',
    'org.gnome.Resources.desktop',
    'net.nokyan.Resources.desktop',
    'io.missioncenter.MissionCenter.desktop',
    'org.kde.plasma-systemmonitor.desktop',
];

export function findSystemMonitor() {
    const system = Shell.AppSystem.get_default();
    for (const id of APPS) {
        const app = system.lookup_app(id);
        if (app)
            return app;
    }
    return null;
}

/** @returns {boolean} false when no known app is installed */
export function openSystemMonitor() {
    const app = findSystemMonitor();
    app?.activate();
    return app !== null;
}
