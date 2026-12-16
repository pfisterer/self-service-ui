import { describe, expect, it } from 'vitest';
import { featureOpen } from './feature-gates.js';

describe('feature gates', () => {
    it('leaves the other gates open unless closed', () => {
        expect(featureOpen({}, 'estimator')).toBe(true);
        expect(featureOpen({ features: { estimator: false } }, 'estimator')).toBe(false);
    });

});
