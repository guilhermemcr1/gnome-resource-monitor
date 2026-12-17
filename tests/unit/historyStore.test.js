import {HistoryStore} from '../../src/core/history.js';

describe('history store', () => {
    const make = () => {
        const state = {values: {'cpu/core0/usage': 1, 'cpu/core1/usage': 2, 'sensor/cpu-temp': 50}, collected: true};
        const registry = {
            getReading: id => (id in state.values ? {value: state.values[id], available: true} : null),
            collected: () => state.collected,
            resolve: id => (id === 'cpu/cores/usage' ? ['cpu/core0/usage', 'cpu/core1/usage'] : id === 'sensor/cpu-temp' ? ['hwmon/x/t'] : [id]),
        };
        return {state, store: new HistoryStore(registry)};
    };

    it('tracks each core, and automatic ids under their own name', () => {
        const {store} = make();
        store.track(['cpu/cores/usage', 'sensor/cpu-temp']);
        store.record();
        expect(store.get('cpu/core1/usage').samples).toEqual([2]);
        expect(store.get('sensor/cpu-temp').samples).toEqual([50]);
    });

    it('leaves a gap when a reading was not collected in the cycle', () => {
        const {store, state} = make();
        store.track(['cpu/core0/usage']);
        store.record();
        state.collected = false;
        store.record();
        expect(store.get('cpu/core0/usage').samples).toEqual([1, null]);
    });

    it('tells a failed reading (a ping without an answer) from a gap', () => {
        const registry = {getReading: () => ({value: null, available: true, failed: true}), collected: () => true, resolve: id => [id]};
        const store = new HistoryStore(registry);
        store.get('ping/x/last');
        store.record();
        expect(Number.isNaN(store.get('ping/x/last').samples[0])).toBe(true);
        expect(store.get('ping/x/last').max()).toBe(0);
    });

    it('records a reading with a sequence once per new value of it, in its own capacity', () => {
        let reading = {value: 20, available: true, sequence: '1'};
        const store = new HistoryStore({getReading: () => reading, collected: () => true, resolve: id => [id]});
        store.setCapacity(['ping/x/last'], 2);
        store.record();
        store.record(); // same probe, read again in the next cycle
        reading = {value: null, available: true, failed: true, sequence: '2'};
        store.record();
        reading = {value: 30, available: true, sequence: '3'};
        store.record();
        const {samples, capacity} = store.get('ping/x/last');
        expect(capacity).toBe(2);
        expect(samples.length).toBe(2);
        expect(Number.isNaN(samples[0])).toBe(true);
        expect(samples[1]).toBe(30);
    });
});
