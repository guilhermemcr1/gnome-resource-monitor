#!/usr/bin/env bash
# Runs inside a container (or on the host, for its own Shell): starts an isolated headless
# GNOME Shell with the extension and checks it. Usage: inside.sh <extension.zip> <output dir>
set -uo pipefail
ZIP=$1 OUT=$2
UUID=gnome-resource-monitor@localhost
SCHEMA=org.gnome.shell.extensions.gnome-resource-monitor
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

if [[ -z ${RM_INNER:-} ]]; then
    ROOT=$(mktemp -d)
    mkdir -p "$ROOT"/{config/glib-2.0/settings,data/gnome-shell/extensions/$UUID,cache,state,runtime} "$OUT"
    chmod 700 "$ROOT/runtime"
    EXT=$ROOT/data/gnome-shell/extensions/$UUID
    unzip -q "$ZIP" -d "$EXT" && glib-compile-schemas --strict "$EXT/schemas" || exit 1
    cat > "$ROOT/config/glib-2.0/settings/keyfile" <<EOF
[org/gnome/shell]
enabled-extensions=['$UUID']
welcome-dialog-last-shown-version='999'
[org/gnome/shell/extensions/gnome-resource-monitor]
ping-targets=[('127.0.0.1','Local'),('does.not.exist.invalid','Broken')]
ping-interval=1
panel-items=[{'id': <'cpu/total/usage'>}, {'id': <'memory/ram/percent'>, 'format': <'bar'>}, {'id': <'cpu/cores/usage'>, 'format': <'bar'>}, {'id': <'cpu/total/frequency'>, 'format': <'graph'>}, {'id': <'net/total/rxtx'>}, {'id': <'ping/127.0.0.1/last'>}, {'id': <'ping/does.not.exist.invalid/avg'>, 'show-label': <true>}]
EOF
    # A private bus stands in for the system one, so nothing outside this run is reached.
    env -u DISPLAY -u WAYLAND_DISPLAY -u DBUS_SESSION_BUS_ADDRESS RM_INNER=1 EXT="$EXT" \
        XDG_CONFIG_HOME="$ROOT/config" XDG_DATA_HOME="$ROOT/data" XDG_CACHE_HOME="$ROOT/cache" \
        XDG_STATE_HOME="$ROOT/state" XDG_RUNTIME_DIR="$ROOT/runtime" GSETTINGS_BACKEND=keyfile \
        dbus-run-session -- bash -c 'export DBUS_SYSTEM_BUS_ADDRESS=$DBUS_SESSION_BUS_ADDRESS; exec dbus-run-session -- "$@"' \
        _ bash "${BASH_SOURCE[0]}" "$ZIP" "$OUT" 2>"$OUT/session.log"
    status=$?
    sleep 1; rm -rf "$ROOT" 2>/dev/null || { sleep 2; rm -rf "$ROOT"; }
    exit $status
fi

LOG=$OUT/shell.log
FAILED=0
gnome-shell --headless --wayland $(gnome-shell --help | grep -q -- --no-x11 && echo --no-x11) \
    --unsafe-mode --virtual-monitor 1920x1080 >"$LOG" 2>&1 &
SHELL_PID=$!

ev() {
    gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
        --method org.gnome.Shell.Eval "$1" 2>&1
}
shot() {
    gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot \
        --method org.gnome.Shell.Screenshot.Screenshot false false "$OUT/$1.png" >/dev/null 2>&1
}
gs() { gsettings --schemadir "$EXT/schemas" set "$SCHEMA" "$@"; }
# check <name> <JS expression that must be true>
check() {
    local result
    result=$(ev "!!($2)")
    if [[ $result == "(true, 'true')" ]]; then
        echo "  ✓ $1"
    else
        echo "  ✗ $1: $result"
        FAILED=1
    fi
}
click() { # x y button
    ev "rmTest.move($1, $2); 1" >/dev/null; sleep 0.4
    ev "rmTest.button($3, true); 1" >/dev/null; sleep 0.1
    ev "rmTest.button($3, false); 1" >/dev/null; sleep "${4:-1.5}"
}
number() { ev "Math.round($1)" | grep -oE -- "-?[0-9]+" | tail -1; }

for _ in $(seq 60); do
    [[ $(ev "Main.layoutManager._startingUp === false") == "(true, 'true')" ]] && break
    kill -0 $SHELL_PID 2>/dev/null || break
    sleep 1
done
if ! kill -0 $SHELL_PID 2>/dev/null; then
    echo "  ✗ the Shell did not start"; tail -20 "$LOG"; exit 1
fi
ev "$(cat "$HERE/helpers.js")" >/dev/null
ev "Main.overview.hide(); 1" >/dev/null
sleep 12

check "extension active" "Main.extensionManager.lookup('$UUID')?.state === 1"
if ((FAILED)); then
    ev "JSON.stringify(Main.extensionManager.lookup('$UUID'), ['state', 'error'])"
    grep -E "JS ERROR|$UUID" -A4 "$LOG" | cut -c1-300 | head -20
    kill $SHELL_PID
    exit 1
fi
check "no load error" "!Main.extensionManager.lookup('$UUID')?.error"
check "7 items visible in the top bar" "rmTest.indicator()._items.filter(i => i.actor.visible).length === 7"
check "CPU item shows a whole percentage" "/^[0-9]+%\$/.test(rmTest.indicator()._items[0]._value.text)"
check "ping answered by 127.0.0.1" "/ ms\$/.test(rmTest.indicator()._items[5]._value.text)"
check "broken address shown as no answer" "rmTest.indicator()._items[6]._value.text === '—'"
shot panel

X=$(number "rmTest.indicator().get_transformed_position()[0] + rmTest.indicator().width / 2")
# the first event of a new virtual pointer is lost in some versions
ev "rmTest.move(600, 600); 1" >/dev/null; sleep 0.5
ev "rmTest.move(610, 610); 1" >/dev/null; sleep 0.5
click "$X" 15 1 4
check "left click opens the menu" "rmTest.indicator().menu.isOpen"
check "cards built" "rmTest.indicator()._details._cards.length >= 5"
check "cards in two columns of similar height" "(c => c.length === 2 && c.every(x => x.get_n_children() > 1))(rmTest.indicator()._details._list.get_children().at(-1).get_children())"
check "menu fits the screen" "rmTest.indicator().menu.actor.height <= 1080"
check "graphs have history from before the opening" "rmTest.indicator()._ctx.history.get('cpu/total/usage').samples.filter(v => v !== null).length >= 3"
shot menu
if [[ ${LANG:-} == pt_BR* ]]; then
    check "menu in Portuguese" "rmTest.texts(rmTest.indicator()._details._actor).includes('Temperaturas')"
fi
check "cards expand" "rmTest.expandAll() > 0"
sleep 2.5
shot menu-expanded
check "copy summary" "(rmTest.indicator()._details._copySummary(), true)"
ev "globalThis.rmCards = null; import('file://$HERE/cards-check.js').then(m => m.checkCards('file://$EXT')).then(p => { rmCards = p; }, e => { rmCards = [String(e), e.stack]; }); 1" >/dev/null
sleep 2
check "cards of other computers (24 threads, 2 batteries, hidden, renamed)" "rmCards.length === 0"
[[ $(ev "rmCards.length === 0") == "(true, 'true')" ]] || ev "rmCards.join(' ## ')" | cut -c1-1500
click "$X" 15 1
check "left click closes the menu" "!rmTest.indicator().menu.isOpen"
click "$X" 15 2
check "middle click does not open the menu" "!rmTest.indicator().menu.isOpen"
click "$X" 15 3 8
check "right click opens the preferences" "!!rmTest.prefsWindow()"
check "right click does not open the menu" "!rmTest.indicator().menu.isOpen"
shot prefs-1
if [[ $(ev "!!rmTest.prefsWindow()") == "(true, 'true')" ]]; then
    read -r WX WY WW WH < <(ev "(r => [r.x, r.y, r.width, r.height].join(' '))(rmTest.prefsWindow().get_frame_rect())" | grep -oE "[0-9]+( [0-9]+){3}")
    click $((WX + WW / 2)) $((WY + 22)) 1
    # tabs share the bar (clamped to 615 px) equally
    for n in 2 3 4 5 6; do
        click $((WX + WW / 2 - 308 + (2 * n - 1) * 51)) $((WY + WH - 26)) 1
        shot "prefs-$n"
    done
    click "$X" 15 3 2
    check "right click again keeps a single preferences window" "rmTest.prefsWindows().length === 1"
fi

gs cpu-medium 1; gs cpu-high 1; gs alert-duration 5; gs alerts-enabled true
for _ in $(seq 12); do timeout 1 sh -c 'while :; do :; done'; done
check "alerts are notified" "rmTest.notifications().length >= 2"
check "high level color in the top bar" "rmTest.indicator()._items[0]._value.get_style()?.includes('#ff7b63')"
shot alert
gs alerts-enabled false; gs panel-compact false; gs panel-scale 0.8; gs language en; gs temperature-unit fahrenheit
gs ping-targets "[('127.0.0.1','Renamed')]"
sleep 4
PING_CARDS="rmTest.indicator()._ctx.registry.listSources().filter(s => s.category === 'ping').map(s => s.label).join()"
check "removed address is gone" "$PING_CARDS === 'Renamed'"
check "settings applied live" "/[.][0-9]%\$/.test(rmTest.indicator()._items[0]._value.text)"
click "$(number "rmTest.indicator().get_transformed_position()[0] + rmTest.indicator().width / 2")" 15 1 3
check "menu works after the changes" "rmTest.indicator().menu.isOpen && rmTest.indicator()._details._cards.length >= 5"
DISPLAY_NAME=$(basename "$(ls "$XDG_RUNTIME_DIR"/wayland-? | head -1)")
# the Shell's preferences code needs its private Shew library
SHEW=$(dirname "$(ls /usr/lib64/gnome-shell/libshew-0.so /usr/lib/gnome-shell/libshew-0.so 2>/dev/null | head -1)")
GI_TYPELIB_PATH=$SHEW/girepository-1.0 LD_LIBRARY_PATH=$SHEW WAYLAND_DISPLAY=$DISPLAY_NAME GDK_BACKEND=wayland gjs -m "$HERE/prefs-dialogs.js" "$EXT" "$OUT" 2>"$OUT/prefs.log" || FAILED=1
sleep 2
check "defaults reach the top bar" "rmTest.indicator()._items.length === 4"
for _ in 1 2 3; do
    ev "Main.extensionManager.disableExtension('$UUID'); 1" >/dev/null; sleep 1
    ev "Main.extensionManager.enableExtension('$UUID'); 1" >/dev/null; sleep 2
done
check "survives disable and enable" "Main.extensionManager.lookup('$UUID').state === 1 && !!rmTest.indicator()"
ev "Main.extensionManager.disableExtension('$UUID'); 1" >/dev/null; sleep 2
check "nothing left in the top bar when disabled" "!rmTest.indicator()"
if pgrep -P "$SHELL_PID" -x ping >/dev/null; then
    echo "  ✗ ping still running after disable"; FAILED=1
else
    echo "  ✓ no ping left running"
fi
kill $SHELL_PID; wait $SHELL_PID 2>/dev/null

PROBLEMS=$(grep -hE "JS ERROR|JS WARNING|$UUID|resource-monitor|Gtk-CRITICAL|Adwaita-CRITICAL|St-CRITICAL|Clutter-CRITICAL|from markup" "$LOG" "$OUT/session.log" "$OUT/prefs.log" |
    # not ours: accessibility is off here, and the system monitor the middle click opened
    grep -vE "Unable to register the application.*atspi|^\((resources|gnome-system-monitor|missioncenter):" | sort | uniq -c)
if [[ -n $PROBLEMS ]]; then
    echo "  ✗ messages in the log:"; echo "$PROBLEMS" | cut -c1-300 | head -20; FAILED=1
else
    echo "  ✓ clean log"
fi
exit $FAILED
