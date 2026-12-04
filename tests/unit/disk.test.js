import {parseDiskstats, isWholeDisk, SECTOR_BYTES} from '../../src/providers/disk/parse.js';

const STATS = ` 259       0 nvme0n1 1000 0 20000 100 500 0 8000 50 0 200 150 0 0 0 0 0 0
 259       1 nvme0n1p1 10 0 200 1 5 0 80 1 0 2 2 0 0 0 0 0 0
   7       0 loop0 5 0 10 0 0 0 0 0 0 0 0 0 0 0 0 0 0
 252       0 zram0 5 0 10 0 9 0 99 0 0 0 0 0 0 0 0 0 0
 253       0 dm-0 1 0 1 0 1 0 1 0 0 0 0 0 0 0 0 0 0
`;

describe('disk parse', () => {
    it('parses sectors read/written into bytes (×512)', () => {
        const d = parseDiskstats(STATS);
        const nvme = d.find(x => x.name === 'nvme0n1');
        expect(SECTOR_BYTES).toBe(512);
        expect(nvme.readBytes).toBe(20000 * 512);
        expect(nvme.writeBytes).toBe(8000 * 512);
    });

    it('whole disks only: listed in /sys/block and not loop/ram/zram/dm', () => {
        const block = ['nvme0n1', 'loop0', 'zram0', 'dm-0', 'sda'];
        expect(isWholeDisk('nvme0n1', block)).toBe(true);
        expect(isWholeDisk('nvme0n1p1', block)).toBe(false);
        expect(isWholeDisk('loop0', block)).toBe(false);
        expect(isWholeDisk('zram0', block)).toBe(false);
        expect(isWholeDisk('dm-0', block)).toBe(false);
        expect(isWholeDisk('sda', block)).toBe(true);
    });

    it('garbage input', () => {
        expect(parseDiskstats(null)).toEqual([]);
        expect(parseDiskstats('x y\n')).toEqual([]);
    });
});
