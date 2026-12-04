#!/usr/bin/env bash
# Test the extension in a VIRTUAL GNOME Shell, never touching the real session.
#
#   tools/devkit.sh              pack + open a nested GNOME Shell in a window (needs mutter-devkit)
#   tools/devkit.sh --headless   pack + run an invisible Shell for a few seconds and report errors
#   tools/devkit.sh --reset ...  start from a clean virtual configuration
#
# Isolation: the virtual Shell gets its own D-Bus session (dbus-run-session), its own
# XDG config/data/cache/state dirs and GSettings in a keyfile (GSETTINGS_BACKEND=keyfile).
# Your dconf, your enabled-extensions list and ~/.local/share/gnome-shell are not used.
# Preferences changed inside the virtual Shell persist between runs (until --reset).
set -euo pipefail

UUID=gnome-resource-monitor@localhost
REPO=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
STATE=${RM_DEVKIT_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/gnome-resource-monitor-devkit}
MODE=window
SECONDS_HEADLESS=15

while (($#)); do
    case $1 in
        --headless) MODE=headless; [[ ${2:-} =~ ^[0-9]+$ ]] && SECONDS_HEADLESS=$2 && shift ;;
        --reset) rm -rf "$STATE" ;;
        -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
        *) echo "opção desconhecida: $1" >&2; exit 2 ;;
    esac
    shift
done

if [[ $MODE == window && ! -x /usr/libexec/mutter-devkit ]]; then
    echo "O modo janela precisa do pacote mutter-devkit:  sudo dnf install mutter-devkit" >&2
    echo "(ou use:  tools/devkit.sh --headless)" >&2
    exit 1
fi

mkdir -p "$STATE"/{config/glib-2.0/settings,data/gnome-shell/extensions,cache,state,runtime,pack}
chmod 700 "$STATE/runtime"

# 1. Pack exactly what would be installed, and install it into the virtual data dir only.
gnome-extensions pack --force --extra-source=src --extra-source=icons --podir=po \
    --out-dir="$STATE/pack" "$REPO" >/dev/null
EXT="$STATE/data/gnome-shell/extensions/$UUID"
rm -rf "$EXT" && mkdir -p "$EXT"
unzip -q "$STATE/pack/$UUID.shell-extension.zip" -d "$EXT"
glib-compile-schemas --strict "$EXT/schemas"

# 2. Virtual GSettings: enable only this extension (kept between runs once created).
KEYFILE="$STATE/config/glib-2.0/settings/keyfile"
if [[ ! -f $KEYFILE ]]; then
    cat > "$KEYFILE" <<EOF
[org/gnome/shell]
enabled-extensions=['$UUID']
welcome-dialog-last-shown-version='999'
EOF
fi

LOG="$STATE/shell.log"
COMMON=(
    XDG_CONFIG_HOME="$STATE/config" XDG_DATA_HOME="$STATE/data"
    XDG_CACHE_HOME="$STATE/cache" XDG_STATE_HOME="$STATE/state"
    GSETTINGS_BACKEND=keyfile
)
echo "Sessão virtual em: $STATE  (log: $LOG)"

if [[ $MODE == window ]]; then
    # The devkit viewer is a window on the current desktop, so the host display stays visible.
    echo "Feche a janela do devkit para encerrar. Para testar uma alteração, rode o script de novo."
    env "${COMMON[@]}" dbus-run-session -- gnome-shell --devkit --wayland 2>&1 | tee "$LOG"
else
    # Inside the private bus: start the Shell, let it run, then ask it for the extension state.
    INNER='
        gnome-shell --headless --wayland --no-x11 --virtual-monitor 1920x1080 >"$LOG" 2>&1 &
        pid=$!
        timeout "$SECS" tail -f /dev/null || true
        info=$(gdbus call --session --dest org.gnome.Shell.Extensions \
            --object-path /org/gnome/Shell/Extensions \
            --method org.gnome.Shell.Extensions.GetExtensionInfo "$UUID" 2>&1 || true)
        kill $pid 2>/dev/null; wait $pid 2>/dev/null
        echo "$info" | grep -oE "'\''(state|error)'\'': <[^>]*>" | tr "\n" " "'
    RESULT=$(env -u DISPLAY -u WAYLAND_DISPLAY -u DBUS_SESSION_BUS_ADDRESS "${COMMON[@]}" \
        XDG_RUNTIME_DIR="$STATE/runtime" LOG="$LOG" SECS="$SECONDS_HEADLESS" UUID="$UUID" \
        dbus-run-session -- bash -c "$INNER" 2>/dev/null)
    echo "Shell virtual rodou por ${SECONDS_HEADLESS}s. Estado da extensão: ${RESULT:-desconhecido}"
    # ExtensionState: 1 = ENABLED (anything else means it did not come up)
    if [[ $RESULT != *"'state': <1.0>"* ]]; then
        echo "❌ A extensão não ficou ativa no Shell virtual."
        grep -E "JS ERROR|$UUID|resource-monitor" "$LOG" | cut -c1-400 || true
        exit 1
    fi
fi

# 3. Report: anything from this extension or any JS error is a failure.
ERRORS=$(grep -E "JS ERROR|JS WARNING|resource-monitor|$UUID" "$LOG" || true)
if [[ -n $ERRORS ]]; then
    echo "❌ Problemas encontrados no log:"
    echo "$ERRORS" | cut -c1-400
    exit 1
fi
echo "✅ Nenhum erro da extensão no log."
