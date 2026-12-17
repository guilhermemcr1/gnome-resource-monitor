// User-visible category names (data-model.md Source.category), shared by menu and prefs.
import {_} from './i18n.js';

export const CATEGORY_LABELS = {
    cpu: () => _('Processor'),
    memory: () => _('Memory'),
    disk: () => _('Disks'),
    network: () => _('Network'),
    ping: () => _('Ping'),
    gpu: () => _('Graphics'),
    sensors: () => _('Sensors'),
    battery: () => _('Battery'),
    processes: () => _('Processes'),
};

export const categoryLabel = c => CATEGORY_LABELS[c]?.() ?? c;
