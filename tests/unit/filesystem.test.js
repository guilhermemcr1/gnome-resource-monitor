import {parseMounts, localMounts} from '../../src/providers/filesystem/parse.js';

const MOUNTS = `/dev/nvme0n1p3 / btrfs rw,subvol=/root 0 0
/dev/nvme0n1p3 /home btrfs rw,subvol=/home 0 0
/dev/nvme0n1p1 /boot/efi vfat rw 0 0
proc /proc proc rw 0 0
tmpfs /tmp tmpfs rw 0 0
server:/export /mnt/nfs nfs4 rw 0 0
//nas/share /mnt/smb cifs rw 0 0
user@host:/ /mnt/ssh fuse.sshfs rw 0 0
/dev/sdb1 /run/media/user/My\\040Disk exfat rw 0 0
`;

describe('filesystem parse', () => {
    it('parses and decodes octal escapes', () => {
        const m = parseMounts(MOUNTS);
        expect(m.length).toBe(9);
        expect(m[8].mountpoint).toBe('/run/media/user/My Disk');
    });

    it('keeps only local filesystems, dedupes btrfs subvolumes', () => {
        const l = localMounts(parseMounts(MOUNTS));
        expect(l.map(x => x.mountpoint)).toEqual(['/', '/boot/efi', '/run/media/user/My Disk']);
    });

    it('never selects network filesystems', () => {
        const l = localMounts(parseMounts(MOUNTS));
        expect(l.some(x => ['nfs4', 'cifs', 'fuse.sshfs'].includes(x.fstype))).toBe(false);
    });
});
