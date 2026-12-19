import { describe, expect, it } from 'vitest';
import { lifetimeOptions, lifetimeHours } from './openstack-lifetimes.js';

describe('lifetimeOptions', () => {
    it('offers unlimited, 1, 30 and 90 days, sending null, 24, 720 and 2160 hours', () => {
        const o = lifetimeOptions(0);
        expect(o.map(x => x.value)).toEqual(['never', '24', '720', '2160']);
        expect(lifetimeHours('never')).toBeNull();
        expect(lifetimeHours('24')).toBe(24);
        expect(lifetimeHours('2160')).toBe(2160);
    });
    it('hides unlimited and disables what exceeds the maximum', () => {
        const o = lifetimeOptions(720);
        expect(o.map(x => x.value)).toEqual(['24', '720', '2160']);
        expect(o.map(x => !!x.disabled)).toEqual([false, false, true]);
    });
});
