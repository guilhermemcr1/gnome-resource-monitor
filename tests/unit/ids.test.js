import * as ids from '../../src/core/ids.js';

describe('ids', () => {
    it('joins segments', () => {
        expect(ids.readingId('cpu', 'core3', 'usage')).toBe('cpu/core3/usage');
        expect(ids.readingId('gpu/0000:01:00.0', 'usage')).toBe('gpu/0000:01:00.0/usage');
    });

    it('escapes slashes inside a segment', () => {
        expect(ids.escapeSegment('a/b')).toBe('a_b');
    });

    it('escapes mountpoints', () => {
        expect(ids.mountSegment('/')).toBe('_');
        expect(ids.mountSegment('/home')).toBe('_home');
        expect(ids.readingId('fs', ids.mountSegment('/run/media/x'), 'percent')).toBe('fs/_run_media_x/percent');
    });

    it('builds stable hwmon source ids', () => {
        expect(ids.hwmonSourceId('nvme', '0000:04:00.0')).toBe('hwmon/nvme-0000:04:00.0');
        expect(ids.hwmonSourceId('acpitz', null)).toBe('hwmon/acpitz-virtual');
        expect(ids.hwmonSourceId('iwlwifi_1', 'a/b')).toBe('hwmon/iwlwifi_1-a_b');
    });

    it('validates ids', () => {
        expect(ids.isValidId('cpu/total/usage')).toBe(true);
        expect(ids.isValidId('hwmon/coretemp-coretemp.0/temp1/temperature')).toBe(true);
        expect(ids.isValidId('cpu')).toBe(false);
        expect(ids.isValidId('cpu//usage')).toBe(false);
        expect(ids.isValidId('cpu/to tal/usage')).toBe(false);
        expect(ids.isValidId('')).toBe(false);
        expect(ids.isValidId(null)).toBe(false);
    });

    it('recognizes aggregated ids', () => {
        expect(ids.isAggregate('cpu/cores/usage')).toBe(true);
        expect(ids.isAggregate('sensor/cpu-temp')).toBe(true);
        expect(ids.isAggregate('gpu/primary/usage')).toBe(true);
        expect(ids.isAggregate('cpu/total/usage')).toBe(false);
        expect(ids.isAggregate('net/total/rx')).toBe(false);
        expect(ids.isAggregate('net/total/rxtx')).toBe(true);
        expect(ids.netPairBase('net/wlp0s20f3/rxtx')).toBe('net/wlp0s20f3');
        expect(ids.netPairBase('net/total/rx')).toBeNull();
        expect(ids.netPairIds('net/total/rxtx')).toEqual(['net/total/tx', 'net/total/rx']);
    });

    it('splits gpu primary metric', () => {
        expect(ids.gpuPrimaryMetric('gpu/primary/vram_used')).toBe('vram_used');
        expect(ids.gpuPrimaryMetric('gpu/0000:01:00.0/usage')).toBeNull();
    });

    it('extracts the last segment', () => {
        expect(ids.lastSegment('hwmon/nct-x/fan2/rpm')).toBe('rpm');
    });
});
