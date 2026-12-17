// Short names for top-bar items (data-model.md PanelItem.label).
// The menu shows readings under their source ("Usage" under the CPU model), but in the
// bar a reading stands alone, so it needs a name that says what it is: "CPU", "RAM"...
// Order: the item's own `label` > the sensor alias (sensor-aliases) > the default below.
import {_} from './i18n.js';
import {CPU_CORES_USAGE, CPU_TEMP, GPU_PRIMARY_PREFIX, netPairBase} from './ids.js';

/** Default short name for a panel ID; never empty. */
export function defaultPanelName(registry, id) {
    const alias = registry.aliasFor?.(id);
    if (alias)
        return alias;
    if (id === CPU_CORES_USAGE || id === CPU_TEMP)
        return _('CPU');
    if (id.startsWith(GPU_PRIMARY_PREFIX) || id.startsWith('gpu/'))
        return _('GPU');

    const [category, source] = id.split('/');
    const sourceLabel = registry.getSource(`${category}/${source}`)?.label;
    const readingLabel = registry.describe(id)?.label;
    switch (category) {
    case 'cpu':
        // per-core and load readings already carry a precise label ("Core 3", "Load average (1 min)")
        return source === 'total' ? _('CPU') : readingLabel ?? _('CPU');
    case 'memory':
        return source === 'swap' ? _('Swap') : _('RAM');
    case 'net':
        return source === 'total' ? _('Network') : sourceLabel ?? source; // interface name
    case 'ping':
        return sourceLabel ?? source; // the name given to the address, or the address
    case 'disk':
        return source === 'total' ? _('Disks') : sourceLabel ?? source; // device name, e.g. nvme0n1
    case 'fs':
        return sourceLabel ?? source; // mount point, e.g. "/" or "/home"
    case 'battery':
        return source === 'ac' ? _('AC adapter') : _('Battery');
    default:
        // hwmon, acpifan...: the sensor's own label ("Package id 0", "Fan 1", "Composite")
        if (netPairBase(id))
            return _('Network');
        return readingLabel ?? sourceLabel ?? id;
    }
}

/** Name shown in the bar for a PanelItem. */
export function panelName(registry, item) {
    const custom = item.label?.trim();
    return custom || defaultPanelName(registry, item.id);
}
