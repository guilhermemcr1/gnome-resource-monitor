// Declarative provider list (contracts/provider-interface.md P6).
// Adding a provider = one import + one entry; no other provider changes.
import {CpuProvider} from './cpu/provider.js';
import {MemoryProvider} from './memory/provider.js';
import {NetworkProvider} from './network/provider.js';
import {PingProvider} from './ping/provider.js';
import {HwmonProvider} from './hwmon/provider.js';
import {DiskProvider} from './disk/provider.js';
import {FilesystemProvider} from './filesystem/provider.js';
import {ProcessesProvider} from './processes/provider.js';
import {AcpiFanProvider} from './acpifan/provider.js';
import {BatteryProvider} from './battery/provider.js';
import {AmdGpuProvider} from './gpu-amd/provider.js';
import {IntelGpuProvider} from './gpu-intel/provider.js';
import {NvidiaGpuProvider} from './gpu-nvidia/provider.js';

export const PROVIDERS = [
    CpuProvider,
    MemoryProvider,
    NetworkProvider,
    PingProvider,
    HwmonProvider,
    DiskProvider,
    FilesystemProvider,
    ProcessesProvider,
    AcpiFanProvider,
    BatteryProvider,
    AmdGpuProvider,
    IntelGpuProvider,
    NvidiaGpuProvider,
];

/**
 * Instantiate every provider with a shared io helper.
 * @param {object} io
 * @param {{findProgram?: (name: string) => string|null}} [opts] injectable for tests
 */
export function createProviders(io, opts = {}) {
    return PROVIDERS.map(P => new P({io, ...opts}));
}
