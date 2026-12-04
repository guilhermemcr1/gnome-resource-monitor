#!/usr/bin/env bash
# Capture a sanitized snapshot of the /proc and /sys files the providers read.
# Usage: tools/capture-fixture.sh <out-dir>
#
# Privacy: copies only a whitelist of attributes, never serial numbers, model names,
# uevent files or MAC addresses, rewrites user-specific paths, and fails if the
# current user name still appears in the output.
# Safety: never reads arbitrary device attributes (only whitelisted names), and skips
# GPU attributes when the GPU is runtime-suspended (reading them could wake it).
set -euo pipefail

OUT=${1:?usage: $0 <out-dir>}
mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)

copy() { # copy <abs-path> : copies a regular readable file, silently skips otherwise
    local src=$1 dst="$OUT$1"
    [[ -f $src && -r $src ]] || return 0
    mkdir -p "$(dirname "$dst")"
    cat "$src" > "$dst" 2>/dev/null || rm -f "$dst"
}

link() { # link <abs-symlink-path> : recreate symlink with the same basename target
    local src=$1 dst="$OUT$1" target
    [[ -L $src ]] || return 0
    target=$(basename "$(readlink "$src")")
    mkdir -p "$(dirname "$dst")"
    ln -sfn "../../devices/$target" "$dst"
}

# ---- /proc ----
for f in stat meminfo loadavg net/dev diskstats; do copy "/proc/$f"; done
mkdir -p "$OUT/proc/self"
cat /proc/self/mounts > "$OUT/proc/self/mounts"
grep -E '^(VmRSS):' /proc/self/status > "$OUT/proc/self/status" || true
cat /proc/self/statm > "$OUT/proc/self/statm"

# ---- CPU frequency ----
for d in /sys/devices/system/cpu/cpu[0-9]*; do
    copy "$d/cpufreq/scaling_cur_freq"
done

# ---- hwmon ----
for h in /sys/class/hwmon/hwmon*; do
    [[ -d $h ]] || continue
    copy "$h/name"
    link "$h/device"
    for f in "$h"/{temp,fan,pwm,in,curr,power}*; do
        [[ -f $f ]] || continue
        case $(basename "$f") in
            *_input|*_label|*_max|*_crit|*_average|pwm[0-9]|pwm[0-9]_enable) copy "$f" ;;
        esac
    done
done

# ---- power_supply (no serial/model/manufacturer/uevent) ----
for p in /sys/class/power_supply/*; do
    for a in type scope status capacity online present cycle_count \
             charge_now charge_full charge_full_design current_now \
             energy_now energy_full energy_full_design power_now voltage_now; do
        copy "$p/$a"
    done
done

# ---- ACPI fans (thermal cooling devices) ----
for c in /sys/class/thermal/cooling_device*; do
    copy "$c/type"
    [[ $(cat "$c/type" 2>/dev/null) == Fan ]] || continue
    copy "$c/cur_state"; copy "$c/max_state"; link "$c/device"
    [[ -f $c/device/fan_speed_rpm ]] && copy "$c/device/fan_speed_rpm"
done

# ---- network (device link only, no address files) ----
for n in /sys/class/net/*; do
    link "$n/device"
    mkdir -p "$OUT$n"
done

# ---- block devices ----
for b in /sys/block/*; do mkdir -p "$OUT$b"; link "$b/device"; done

# ---- DRM / GPU ----
# Layout: /sys/class/drm/cardN/device -> ../../../devices/pci/<pci> (like real sysfs)
for card in /sys/class/drm/card[0-9]; do
    [[ -d $card ]] || continue
    dev=$(readlink -f "$card/device")
    pci=$(basename "$dev")
    pcidir="$OUT/sys/devices/pci/$pci"
    mkdir -p "$pcidir/power" "$OUT$card"
    ln -sfn "../../../devices/pci/$pci" "$OUT$card/device"
    cat "$dev/vendor" > "$pcidir/vendor"
    cat "$dev/power/runtime_status" > "$pcidir/power/runtime_status"
    ln -sfn "../../../bus/pci/drivers/$(basename "$(readlink "$dev/driver")")" "$pcidir/driver"
    if [[ $(cat "$dev/power/runtime_status") == suspended ]]; then
        echo "skip $card attributes: GPU is suspended" >&2
        continue
    fi
    for a in gpu_busy_percent mem_info_vram_used mem_info_vram_total; do
        [[ -r $dev/$a ]] && cat "$dev/$a" > "$pcidir/$a"
    done
    for a in rc6_residency_ms rps_act_freq_mhz rps_cur_freq_mhz; do copy "$card/gt/gt0/$a"; done
    for h in "$dev"/hwmon/hwmon*; do
        [[ -d $h ]] || continue
        mkdir -p "$pcidir/hwmon/$(basename "$h")"
        for f in name temp1_input freq1_input power1_average power1_input fan1_input pwm1; do
            [[ -r $h/$f ]] && cat "$h/$f" > "$pcidir/hwmon/$(basename "$h")/$f"
        done
    done
done

# ---- sanitize ----
user=${USER:-$(id -un)}
uid=$(id -u)
find "$OUT" -type f -print0 | xargs -0 sed -i \
    -e "s#/home/$user#/home/user#g" \
    -e "s#/run/media/$user#/run/media/user#g" \
    -e "s#/run/user/$uid#/run/user/1000#g"
find "$OUT" -name 'serial_number' -o -name 'model_name' -o -name 'uevent' -o -name 'address' | xargs -r rm -f

if grep -rqI -- "$user" "$OUT"; then
    echo "ERROR: user name '$user' still present in $OUT:" >&2
    grep -rlI -- "$user" "$OUT" >&2
    exit 1
fi
echo "fixture written to $OUT"
