// Pure parser for /proc/self/mounts (research.md R6).

export const LOCAL_FS = new Set(['ext2', 'ext3', 'ext4', 'xfs', 'btrfs', 'f2fs', 'vfat', 'exfat', 'ntfs', 'ntfs3', 'zfs', 'bcachefs']);

const unescape = s => s.replace(/\\([0-7]{3})/g, (_m, o) => String.fromCharCode(parseInt(o, 8)));

/** @returns {{device:string, mountpoint:string, fstype:string}[]} */
export function parseMounts(text) {
    const out = [];
    for (const line of (text ?? '').split('\n')) {
        const f = line.trim().split(/\s+/);
        if (f.length < 3)
            continue;
        out.push({device: unescape(f[0]), mountpoint: unescape(f[1]), fstype: f[2]});
    }
    return out;
}

/** Local filesystems only (network ones can hang), one entry per device (btrfs subvolumes). */
export function localMounts(mounts) {
    const seen = new Set();
    const out = [];
    for (const m of mounts) {
        if (!LOCAL_FS.has(m.fstype) || seen.has(m.device))
            continue;
        seen.add(m.device);
        out.push(m);
    }
    return out;
}
