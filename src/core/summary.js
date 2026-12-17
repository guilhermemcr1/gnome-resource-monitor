// Plain-text summary of the main readings ("Copy summary" in the menu).
import {_} from './i18n.js';
import {CPU_TEMP} from './ids.js';
import {formatReading, DASH} from './format.js';

export function buildSummary(registry, prefs) {
    const text = id => formatReading(registry.getReading(id), prefs);
    const lines = [];
    const add = (name, ...parts) => {
        const known = parts.filter(p => p && p !== DASH);
        if (known.length)
            lines.push(`${name}: ${known.join(' · ')}`);
    };
    add(_('CPU'), text('cpu/total/usage'), text('cpu/total/frequency'), text(CPU_TEMP));
    for (const [key, name] of [['ram', _('RAM')], ['swap', _('Swap')]]) {
        const used = text(`memory/${key}/used`), total = text(`memory/${key}/total`);
        add(name, text(`memory/${key}/percent`), used === DASH ? null : `${used} / ${total}`);
    }
    for (const s of registry.listSources()) {
        if (s.category === 'gpu' && s.state === 'active')
            add(s.label, text(`${s.id}/usage`), text(`${s.id}/temperature`));
        if (s.id.startsWith('fs/'))
            add(s.label, text(`${s.id}/percent`));
        if (s.category === 'battery')
            add(s.label, text(`${s.id}/percent`), text(`${s.id}/state`));
        if (s.category === 'ping') {
            const answer = registry.getReading(`${s.id}/last`)?.failed ? _('no answer') : text(`${s.id}/last`);
            add(`${_('Ping')} ${s.label}`, answer, _('loss %s').replace('%s', () => text(`${s.id}/loss`)));
        }
    }
    const down = text('net/total/rx'), up = text('net/total/tx');
    add(_('Network'), down === DASH ? null : `↓ ${down}`, up === DASH ? null : `↑ ${up}`);
    return lines.join('\n');
}
