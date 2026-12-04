// Pure parser for /proc/diskstats (research.md R6).
export const SECTOR_BYTES = 512; // fixed by the kernel regardless of the device sector size

/** @returns {{name:string, readBytes:number, writeBytes:number}[]} */
export function parseDiskstats(text) {
    const out = [];
    for (const line of (text ?? '').split('\n')) {
        const f = line.trim().split(/\s+/);
        if (f.length < 10)
            continue;
        const read = Number(f[5]), write = Number(f[9]);
        if (!Number.isFinite(read) || !Number.isFinite(write))
            continue;
        out.push({name: f[2], readBytes: read * SECTOR_BYTES, writeBytes: write * SECTOR_BYTES});
    }
    return out;
}

const EXCLUDED = /^(loop|ram|zram|dm-|md|sr|fd)/;

export function isWholeDisk(name, blockDevices) {
    return blockDevices.includes(name) && !EXCLUDED.test(name);
}
