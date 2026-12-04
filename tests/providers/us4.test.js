import {createIoSpy, fixture} from '../helpers/ioSpy.js';
import {HwmonProvider} from '../../src/providers/hwmon/provider.js';
import {AcpiFanProvider} from '../../src/providers/acpifan/provider.js';
import {BatteryProvider} from '../../src/providers/battery/provider.js';

const DESKTOP = fixture('desktop-amd-nuvoton');
const LAPTOP = fixture('laptop-intel-nvidia/t0');
const HEADLESS = fixture('headless-no-sensors');
const now = s => ({mono: s * 1e6, real: s * 1e6});
const byId = list => Object.fromEntries(list.map(r => [r.id, r]));

describe('US4 providers', () => {
    it('hwmon desktop: rpm, duty %, max when pwm_enable=0, voltages, current, power', async () => {
        const p = new HwmonProvider({io: createIoSpy({root: DESKTOP})});
        const sources = await p.discover();
        const nct = sources.find(s => s.meta.chip === 'nct6798');
        expect(nct.id).toBe('hwmon/nct6798-nct6775.656');
        const ids = nct.readings.map(r => r.id);
        const want = new Set(ids);
        const r = byId(await p.update(want, now(0)));
        const S = 'hwmon/nct6798-nct6775.656';
        expect(r[`${S}/fan1/rpm`].value).toBe(1180);
        expect(r[`${S}/fan2/rpm`].value).toBe(0);
        expect(r[`${S}/fan2/rpm`].available).toBe(true);
        expect(r[`${S}/pwm1/duty`].value).toBe(50);
        expect(r[`${S}/pwm2/duty`].value).toBe(100);
        expect(r[`${S}/pwm2/duty`].max).toBe(true);
        expect(r[`${S}/in1/voltage`].value).toBeCloseTo(12.096, 0.001);
        expect(r[`${S}/curr1/current`].value).toBe(1.5);
        expect(r[`${S}/power1/power`].value).toBeCloseTo(65.25, 0.001);
        expect(nct.readings.find(x => x.id === `${S}/fan1/rpm`).rawLabel).toBe('CPU Fan');
        expect(nct.readings.find(x => x.id === `${S}/fan3/rpm`).label).toBe('Fan 3');
    });

    it('acpifan: laptop exposes on/off levels with stable ids', async () => {
        const p = new AcpiFanProvider({io: createIoSpy({root: LAPTOP})});
        const sources = await p.discover();
        const ids = sources.flatMap(s => s.readings.map(r => r.id));
        expect(ids).toContain('acpifan/PNP0C0B:00/level');
        expect(ids.length).toBe(5);
        const [r] = await p.update(new Set(['acpifan/PNP0C0B:00/level']), now(0));
        expect(r.value).toBe(0);
        expect(r.scaleMax).toBe(1);
    });

    it('battery: laptop BAT1 (charge_* scheme) + AC adapter', async () => {
        const p = new BatteryProvider({io: createIoSpy({root: LAPTOP})});
        const sources = await p.discover();
        expect(sources.map(s => s.id).sort()).toEqual(['battery/BAT1', 'battery/ac']);
        const want = new Set(['battery/BAT1/percent', 'battery/BAT1/health', 'battery/BAT1/state', 'battery/BAT1/cycles', 'battery/ac/online']);
        const r = byId(await p.update(want, now(0)));
        expect(r['battery/BAT1/percent'].value).toBe(100);
        expect(r['battery/BAT1/health'].value).toBeCloseTo(83.75);
        expect(r['battery/BAT1/cycles'].value).toBe(58);
        expect(r['battery/ac/online'].value).toBe('online');
    });

    it('headless: no fans, no battery, no errors', async () => {
        for (const P of [AcpiFanProvider, BatteryProvider]) {
            const p = new P({io: createIoSpy({root: HEADLESS})});
            expect(await p.discover()).toEqual([]);
        }
    });
});
