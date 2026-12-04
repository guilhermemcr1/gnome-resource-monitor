// One long-running child process whose stdout is read line by line, asynchronously
// (research.md R9). Never spawns synchronously; stop()/destroy() kill the child.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export class LineProcess {
    /** @param {{onLine:(line:string)=>void, onExit?:()=>void}} opts */
    constructor({onLine, onExit = () => {}}) {
        this._onLine = onLine;
        this._onExit = onExit;
        this._proc = null;
        this._stream = null;
        this._cancellable = null;
    }

    get running() {
        return this._proc !== null;
    }

    get pid() {
        return this._proc ? Number(this._proc.get_identifier()) : null;
    }

    /** @returns {boolean} whether the process started */
    start(argv) {
        this.stop();
        try {
            this._proc = Gio.Subprocess.new(argv,
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        } catch {
            this._proc = null;
            return false;
        }
        this._cancellable = new Gio.Cancellable();
        this._stream = new Gio.DataInputStream({
            base_stream: this._proc.get_stdout_pipe(),
            close_base_stream: true,
        });
        this._readNext(this._proc, this._stream, this._cancellable);
        return true;
    }

    _readNext(proc, stream, cancellable) {
        stream.read_line_async(GLib.PRIORITY_LOW, cancellable, (s, res) => {
            let line;
            try {
                [line] = s.read_line_finish_utf8(res);
            } catch (e) {
                if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    return;
                if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.PENDING))
                    return; // a previous read is still waiting; it will deliver the data
                line = null;
            }
            if (proc !== this._proc)
                return; // stale callback after stop()/restart
            if (line === null) {
                this.stop();
                this._onExit();
                return;
            }
            try {
                this._onLine(line);
            } catch (e) {
                logError(e, 'resource-monitor: line handler failed');
            }
            this._readNext(proc, stream, cancellable);
        });
    }

    stop() {
        this._cancellable?.cancel();
        this._cancellable = null;
        if (this._proc) {
            this._proc.force_exit();
            this._proc.wait_async(null, null); // reap the child
        }
        this._proc = null;
        this._stream = null;
    }

    destroy() {
        this.stop();
        this._onLine = () => {};
        this._onExit = () => {};
    }
}
