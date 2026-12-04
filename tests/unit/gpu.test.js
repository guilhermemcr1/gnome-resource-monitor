import {parseSmiLine, normalizePci, SMI_QUERY} from '../../src/providers/gpu-nvidia/parse.js';
import {intelBusy} from '../../src/providers/gpu-intel/parse.js';
import {convertAmd} from '../../src/providers/gpu-amd/parse.js';
import {isDedicated} from '../../src/providers/gpu-common.js';

describe('gpu parse', () => {
    it('amd: m°C → °C, µW → W, others unchanged; integrated = PCI bus 0', () => {
        expect(convertAmd('temperature', 61000)).toBe(61);
        expect(convertAmd('power', 95000000)).toBe(95);
        expect(convertAmd('usage', 37)).toBe(37);
        expect(convertAmd('fan', null)).toBeNull();
        expect(isDedicated('0000:00:02.0')).toBe(false);
        expect(isDedicated('0000:01:00.0')).toBe(true);
    });

    it('normalizes nvidia-smi bus ids', () => {
        expect(normalizePci('00000000:01:00.0')).toBe('0000:01:00.0');
        expect(normalizePci('0000:3B:00.0')).toBe('0000:3b:00.0');
    });

    it('parses an nvidia-smi CSV line; [N/A] and [Not Supported] → null', () => {
        const r = parseSmiLine('00000000:01:00.0, 35, 512, 4096, 52, 1500, 18.50, [N/A], NVIDIA GeForce RTX 3050');
        expect(r).toEqual({pci: '0000:01:00.0', usage: 35, vram_used: 512 * 1048576, vram_total: 4096 * 1048576,
            temperature: 52, frequency: 1500e6, power: 18.5, fan: null, name: 'NVIDIA GeForce RTX 3050'});
        expect(parseSmiLine('00000000:02:00.0, [Not Supported], 1, 2, 3, 4, [N/A], 5, X').usage).toBeNull();
        expect(parseSmiLine('garbage')).toBeNull();
        expect(SMI_QUERY.split(',')[0]).toBe('pci.bus_id');
    });

    it('intel busy % = 100 − Δidle/Δt', () => {
        expect(intelBusy(1000, 1500, 0, 1e6)).toBe(50);
        expect(intelBusy(1000, 2000, 0, 1e6)).toBe(0);
        expect(intelBusy(null, 2000, 0, 1e6)).toBeNull();
        expect(intelBusy(2000, 1000, 0, 1e6)).toBeNull();
    });
});
