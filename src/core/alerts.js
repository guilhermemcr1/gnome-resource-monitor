// Alerts: a reading that stays at its "high" limit for a while. Pure state machine; the
// notification itself is shown by src/ui/notifier.js.
import {_} from './i18n.js';
import {CPU_TEMP} from './ids.js';
import {formatReading} from './format.js';
import {levelGroup, levelOf} from './levels.js';
import {defaultPanelName} from './names.js';

export const ALERT_GROUPS = ['cpu', 'memory', 'temperature', 'disk', 'ping'];
const REARM = 0.95; // the value must drop 5% below the limit before it can alert again
const COOLDOWN_US = 300_000_000; // and at most one alert per reading every 5 minutes

/** Reading ids watched for the enabled groups. */
export function alertIds(registry, groups) {
    const ids = [];
    if (groups.includes('cpu'))
        ids.push('cpu/total/usage');
    if (groups.includes('memory'))
        ids.push('memory/ram/percent');
    if (groups.includes('temperature'))
        ids.push(CPU_TEMP);
    for (const s of registry.listSources()) {
        if (groups.includes('disk') && s.id.startsWith('fs/'))
            ids.push(`${s.id}/percent`);
        if (groups.includes('ping') && s.category === 'ping')
            ids.push(`${s.id}/last`);
    }
    return ids;
}

export class AlertTracker {
    constructor() {
        this._states = new Map(); // id → {since, active, firedAt}
    }

    /**
     * @param {{id: string, reading: object|null}[]} entries
     * @param {{limits: object, durationUs: number, nowUs: number}} opts
     * @returns {{id: string, reading: object}[]} alerts to show now
     */
    update(entries, {limits, durationUs, nowUs}) {
        const due = [];
        for (const {id, reading} of entries) {
            if (!this._states.has(id))
                this._states.set(id, {since: null, active: false, firedAt: null});
            const state = this._states.get(id);
            const level = levelOf(reading, limits);
            if (level !== 'high') {
                state.since = null;
                if (level !== null && reading.value < limits[levelGroup(reading)].high * REARM)
                    state.active = false;
                continue;
            }
            state.since ??= nowUs;
            const cooling = state.firedAt !== null && nowUs - state.firedAt < COOLDOWN_US;
            if (state.active || cooling || nowUs - state.since < durationUs)
                continue;
            state.active = true;
            state.firedAt = nowUs;
            due.push({id, reading});
        }
        return due;
    }

    /** After a pause (locked screen): count the time again, but remember what was notified. */
    resume() {
        for (const state of this._states.values())
            state.since = null;
    }

    reset() {
        this._states.clear();
    }
}

const TITLES = {
    cpu: () => _('High CPU usage'),
    memory: () => _('Memory almost full'),
    temperature: () => _('High temperature'),
    disk: () => _('Disk almost full'),
    ping: () => _('High ping'),
};

/** Title and body of the notification for one alert. */
export function alertText(registry, {id, reading}, prefs) {
    const name = defaultPanelName(registry, id);
    if (reading.failed)
        return {title: _('No answer to ping'), body: _('%s is not answering.').replace('%s', () => name)};
    return {title: TITLES[levelGroup(reading)](), body: `${name}: ${formatReading(reading, prefs)}`};
}
