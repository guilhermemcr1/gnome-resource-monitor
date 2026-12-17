// Single-timer scheduler (research.md R11): immediate first cycle, no overlapping
// cycles, suspend/resume detection via real-vs-monotonic clock drift.
import GLib from 'gi://GLib';

const defaultTimer = {
    add: (ms, fn) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        fn();
        return GLib.SOURCE_CONTINUE;
    }),
    remove: id => GLib.source_remove(id),
};

const defaultClock = {
    mono: () => GLib.get_monotonic_time(),
    real: () => GLib.get_real_time(),
};

export class Scheduler {
    /**
     * @param {{interval:number, onTick:(now:{mono:number,real:number})=>Promise<void>,
     *          onResume?:()=>void, timer?:object, clock?:object}} opts
     */
    constructor({interval, onTick, onResume = () => {}, timer = defaultTimer, clock = defaultClock}) {
        this._interval = Math.max(1, interval);
        this._onTick = onTick;
        this._onResume = onResume;
        this._timer = timer;
        this._clock = clock;
        this._sourceId = 0;
        this._running = false;
        this._last = null;
        this._started = false;
        this._scheduledCycle = false;
    }

    get running() {
        return this._running;
    }

    start() {
        if (this._started)
            return null;
        this._started = true;
        const first = this.tick(true); // baseline right away (SC-001)
        this._schedule();
        return first;
    }

    setInterval(seconds) {
        this._interval = Math.max(1, seconds);
        if (this._started) {
            this._unschedule();
            this._schedule();
        }
    }

    /**
     * Whether the running cycle stands for a beat of the timer: only those go into the graphs,
     * which assume one sample per interval. Extra cycles (menu opened, setting changed) do not.
     */
    get scheduledCycle() {
        return this._scheduledCycle;
    }

    /** Runs one cycle unless the previous one is still running. Returns its promise or null. */
    tick(scheduled = false) {
        if (this._running) {
            this._scheduledCycle ||= scheduled; // the beat is taken by the cycle already running
            return null;
        }
        this._scheduledCycle = scheduled;
        const now = {mono: this._clock.mono(), real: this._clock.real()};
        if (this._last) {
            const drift = (now.real - this._last.real) - (now.mono - this._last.mono);
            if (drift > 2 * this._interval * 1e6)
                this._onResume();
        }
        this._last = now;
        this._running = true;
        let work;
        try {
            work = Promise.resolve(this._onTick(now)); // starts synchronously
        } catch (e) {
            work = Promise.reject(e);
        }
        return work
            .catch(e => logError(e, 'resource-monitor: cycle failed'))
            .finally(() => {
                this._running = false;
            });
    }

    _schedule() {
        this._sourceId = this._timer.add(Math.round(this._interval * 1000), () => this.tick(true));
    }

    _unschedule() {
        if (this._sourceId) {
            this._timer.remove(this._sourceId);
            this._sourceId = 0;
        }
    }

    destroy() {
        this._unschedule();
        this._started = false;
        this._onTick = async () => {};
    }
}
