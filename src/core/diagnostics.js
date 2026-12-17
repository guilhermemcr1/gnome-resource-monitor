// Data-source diagnostics for the preferences "Status" page: what was detected on this
// computer, whether it actually answers, and which optional tools/modules are present.
// Pure logic (no Gtk/Shell): registry + io + findProgram are injected, so it is testable.
//
// FR-027: nvidia-smi is never executed here (it would wake a suspended dGPU); NVIDIA
// readings are excluded from the test read and only the tool's presence is checked.
import {_, ngettext} from './i18n.js';
import {CPU_TEMP} from './ids.js';

export const OK = 'ok';
export const WARN = 'warn';
export const MISSING = 'missing';
export const INFO = 'info';

const fmt = (s, ...args) => args.reduce((out, a) => out.replace(/%[sd]/, a), s);

function check(group, title, status, detail, hint = null) {
    return {group, title, status, detail, hint};
}

/** Readings of a source that answered in the test read. */
function answering(registry, source) {
    return source.readings.filter(r => registry.getReading(r.id)?.available !== false).length;
}

/**
 * @param {{registry: object, io: object, findProgram: (name: string) => string|null, now?: {mono:number, real:number}}} opts
 * @returns {Promise<{group: 'sources'|'tools', title: string, status: string, detail: string, hint: string|null}[]>}
 */
export async function diagnose({registry, io, findProgram, now = {mono: 0, real: 0}}) {
    const sources = registry.listSources();
    const by = cat => sources.filter(s => s.category === cat && s.state !== 'gone');
    // not read here: NVIDIA starts nvidia-smi, and each address would start a `ping` left running
    const skippedIds = sources.filter(s => s.meta?.vendor === 'nvidia' || s.category === 'ping').flatMap(s => s.readings.map(r => r.id));

    // One real read of everything (as if the menu were open), except the ids above.
    const hiddenBefore = [...registry.hiddenIds];
    registry.setHidden([...hiddenBefore, ...skippedIds]);
    registry.setMenuOpen(true);
    try {
        await registry.cycle(now);
    } finally {
        registry.setMenuOpen(false);
        registry.setHidden(hiddenBefore);
    }

    const out = [];
    const S = 'sources';

    // CPU
    const [cpu] = by('cpu');
    if (cpu) {
        const cores = cpu.readings.filter(r => /^cpu\/core\d+\/usage$/.test(r.id)).length;
        const freq = cpu.readings.some(r => r.id === 'cpu/total/frequency');
        const ok = answering(registry, cpu) > 0;
        out.push(check(S, _('Processor'), ok ? (freq ? OK : WARN) : MISSING,
            `${cpu.label} · ${fmt(ngettext('%d core', '%d cores', cores), cores)}`,
            freq ? null : _('Frequency unavailable: the kernel does not expose cpufreq on this system.')));
    } else {
        out.push(check(S, _('Processor'), MISSING, _('/proc/stat could not be read.')));
    }

    // CPU temperature
    const [tempId] = registry.resolve(CPU_TEMP);
    const tempChip = tempId ? registry.getSource(registry.describe(tempId)?.sourceId)?.meta?.chip : null;
    out.push(tempId
        ? check(S, _('CPU temperature'), OK, fmt(_('Sensor: %s'), tempChip ?? tempId))
        : check(S, _('CPU temperature'), WARN, _('No CPU temperature sensor found.'),
            _('Intel uses the coretemp kernel module, AMD uses k10temp. Check that it is loaded (lsmod).')));

    // Memory
    out.push(by('memory').length
        ? check(S, _('Memory'), OK, by('memory').map(s => s.label).join(' · '))
        : check(S, _('Memory'), MISSING, _('/proc/meminfo could not be read.')));

    // Network
    const ifaces = by('network').filter(s => s.id !== 'net/total');
    out.push(check(S, _('Network'), ifaces.length ? OK : WARN,
        ifaces.length ? fmt(ngettext('%d interface', '%d interfaces', ifaces.length), ifaces.length) : _('No network interface found.')));

    // Disks (+ temperature, drivetemp for SATA)
    const disks = by('disk').filter(s => s.id.startsWith('disk/') && s.id !== 'disk/total');
    const mounts = by('disk').filter(s => s.id.startsWith('fs/'));
    const withTemp = disks.filter(s => s.readings.some(r => r.kind === 'temperature'));
    const sataNoTemp = disks.filter(s => /^sd[a-z]+$/.test(s.meta?.device ?? '') && !withTemp.includes(s));
    const drivetemp = await io.exists('/sys/module/drivetemp');
    out.push(check(S, _('Disks'), disks.length ? (sataNoTemp.length && !drivetemp ? WARN : OK) : WARN,
        [fmt(ngettext('%d disk', '%d disks', disks.length), disks.length), fmt(ngettext('%d partition', '%d partitions', mounts.length), mounts.length),
            fmt(_('temperature on %d'), withTemp.length)].join(' · '),
        sataNoTemp.length && !drivetemp
            ? _('SATA disk temperature needs the drivetemp kernel module: sudo modprobe drivetemp')
            : null));

    // GPUs
    const gpus = by('gpu');
    if (!gpus.length)
        out.push(check(S, _('Graphics'), INFO, _('No GPU detected.')));
    for (const g of gpus) {
        if (g.state === 'unsupported') {
            out.push(check(S, g.label, MISSING, g.stateReason ?? _('not supported')));
        } else if (g.state === 'sleeping') {
            out.push(check(S, g.label, INFO, _('Sleeping (power saving): readings resume when it wakes up. It is never woken up to be read.')));
        } else if (g.meta?.vendor === 'nvidia') {
            out.push(check(S, g.label, OK, fmt(_('%d readings via nvidia-smi'), g.readings.length)));
        } else {
            const n = answering(registry, g);
            const approx = g.meta?.vendor === 'intel' ? ` · ${_('usage is approximate (RC6 counter)')}` : '';
            out.push(check(S, g.label, n ? OK : WARN, fmt(_('%d of %d readings answering'), n, g.readings.length) + approx));
        }
    }

    // Sensors (hwmon + ACPI fans)
    const sensors = by('sensors');
    const all = sensors.flatMap(s => s.readings);
    const count = kind => all.filter(r => r.kind === kind).length;
    const rpm = count('fan_speed'), duty = count('fan_duty'), levels = count('fan_level');
    const parts = [
        fmt(ngettext('%d temperature', '%d temperatures', count('temperature')), count('temperature')),
        fmt(ngettext('%d fan with RPM', '%d fans with RPM', rpm), rpm),
    ];
    if (duty)
        parts.push(fmt(ngettext('%d PWM fan control', '%d PWM fan controls', duty), duty));
    if (levels)
        parts.push(fmt(ngettext('%d ACPI fan level', '%d ACPI fan levels', levels), levels));
    if (count('voltage'))
        parts.push(fmt(ngettext('%d voltage', '%d voltages', count('voltage')), count('voltage')));
    const sensorsOk = sensors.length && sensors.some(s => answering(registry, s) > 0);
    out.push(check(S, _('Sensors'), sensorsOk ? OK : WARN, parts.join(' · '),
        rpm || duty ? null
            : _('Fan RPM depends on the kernel driver exposing fanN_input (hwmon). Many laptops only expose ACPI fan levels.')));

    // Battery
    const bats = by('battery').filter(s => s.id !== 'battery/ac');
    out.push(bats.length
        ? check(S, _('Battery'), bats.some(b => answering(registry, b) > 0) ? OK : WARN, bats.map(b => b.label).join(' · '))
        : check(S, _('Battery'), INFO, _('No battery (desktop or not exposed by the kernel).')));

    // Processes
    const proc = by('processes')[0];
    out.push(check(S, _('Processes'), proc && answering(registry, proc) > 0 ? OK : WARN,
        _('Read from /proc only while the menu is open.')));

    // ---- optional tools and modules ----
    const T = 'tools';
    const smi = findProgram('nvidia-smi');
    const hasNvidia = gpus.some(g => g.meta?.vendor === 'nvidia') || await io.exists('/sys/module/nvidia');
    if (smi)
        out.push(check(T, 'nvidia-smi', OK, fmt(_('Installed: %s'), smi)));
    else if (hasNvidia)
        out.push(check(T, 'nvidia-smi', MISSING, _('Not installed: NVIDIA GPU readings are unavailable.'),
            _('Install the NVIDIA driver utilities (on Fedora with RPM Fusion: xorg-x11-drv-nvidia-cuda).')));
    else
        out.push(check(T, 'nvidia-smi', INFO, _('Not needed: no NVIDIA GPU with the proprietary driver.')));

    if (sataNoTemp.length || drivetemp) {
        out.push(drivetemp
            ? check(T, 'drivetemp', OK, _('Kernel module loaded (SATA disk temperature).'))
            : check(T, 'drivetemp', WARN, _('Kernel module not loaded: SATA disk temperature unavailable.'),
                'sudo modprobe drivetemp'));
    }
    out.push(check(T, 'lm_sensors · UPower', INFO,
        _('Not needed: the extension reads the kernel directly (/proc and /sys), without extra programs or root.')));
    return out;
}
