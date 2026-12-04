// Shared GPU discovery and parsing (research.md R9).
// FR-027: before touching any GPU attribute, check power/runtime_status; a
// runtime-suspended GPU is reported as `sleeping` (data-model.md Source.state) and
// nothing else of it is read.
import {_} from '../core/i18n.js';

export const VENDORS = {'0x1002': 'amd', '0x8086': 'intel', '0x10de': 'nvidia'};
const VENDOR_LABELS = {amd: 'AMD', intel: 'Intel', nvidia: 'NVIDIA'};

/** @returns {Promise<{card:string, pci:string, vendor:string, driver:string|null, dev:string, cardPath:string}[]>} */
export async function listGpus(io, cancellable = null) {
    const cards = (await io.listDir('/sys/class/drm', cancellable) ?? []).filter(c => /^card\d+$/.test(c));
    const gpus = await Promise.all(cards.map(async card => {
        const cardPath = `/sys/class/drm/${card}`;
        const dev = `${cardPath}/device`;
        const [pci, vendorId, driver] = await Promise.all([
            io.readLinkBasename(dev, cancellable),
            io.readText(`${dev}/vendor`, cancellable),
            io.readLinkBasename(`${dev}/driver`, cancellable),
        ]);
        const vendor = VENDORS[vendorId?.trim()];
        if (!pci || !vendor)
            return null;
        return {card, pci, vendor, driver, dev, cardPath};
    }));
    return gpus.filter(Boolean);
}

export async function isSuspended(io, gpu, cancellable = null) {
    return (await io.readText(`${gpu.dev}/power/runtime_status`, cancellable))?.trim() === 'suspended';
}

/** Integrated GPUs live on PCI bus 0; everything else is treated as dedicated. */
export function isDedicated(pci) {
    return !/^[0-9a-f]{4}:00:/i.test(pci);
}

export function gpuSource(gpu, readings, extra = {}) {
    const dedicated = isDedicated(gpu.pci);
    const kind = dedicated ? _('dedicated') : _('integrated');
    return {
        id: `gpu/${gpu.pci}`, category: 'gpu',
        label: `${VENDOR_LABELS[gpu.vendor]} GPU (${kind})`,
        meta: {vendor: gpu.vendor, dedicated, pci: gpu.pci, card: gpu.card},
        readings, ...extra,
    };
}

export const GPU_READINGS = {
    usage: () => ({label: _('Usage'), kind: 'usage', unit: '%', scaleMax: 100}),
    vram_used: () => ({label: _('Video memory used'), kind: 'bytes', unit: 'B'}),
    vram_total: () => ({label: _('Video memory total'), kind: 'bytes', unit: 'B'}),
    temperature: () => ({label: _('Temperature'), kind: 'temperature', unit: '°C', scaleMax: 100}),
    frequency: () => ({label: _('Frequency'), kind: 'frequency', unit: 'Hz'}),
    power: () => ({label: _('Power'), kind: 'power', unit: 'W'}),
    fan: () => ({label: _('Fan'), kind: 'fan_speed', unit: 'RPM'}),
};

export function reading(pci, metric, overrides = {}) {
    return {id: `gpu/${pci}/${metric}`, rawLabel: metric, pinnable: true, ...GPU_READINGS[metric](), ...overrides};
}

export function int(text) {
    const n = parseInt(text ?? '', 10);
    return Number.isFinite(n) ? n : null;
}
