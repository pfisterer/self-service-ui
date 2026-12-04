import { describe, expect, it } from 'vitest';
import { featureOn, featureOpen, LATEX, UI_V2, withGatedAreas } from './feature-gates.js';

describe('feature gates', () => {
    it('keeps ui-v2 closed unless the config opens it explicitly', () => {
        expect(featureOn({}, UI_V2)).toBe(false);
        expect(featureOn({ features: { [UI_V2]: false } }, UI_V2)).toBe(false);
        expect(featureOn({ features: { [UI_V2]: true } }, UI_V2)).toBe(true);
    });

    it('leaves the other gates open unless closed', () => {
        expect(featureOpen({}, 'estimator')).toBe(true);
        expect(featureOpen({ features: { estimator: false } }, 'estimator')).toBe(false);
    });

    it('leaves the LaTeX resources out where the gate latex is closed, and only there', () => {
        const resources = [{ id: 'cores' }, { id: 'llm-rpm', area: 'llm' }, { id: 'latex-compile-seconds', area: 'latex' }, { id: 'latex-ai', area: 'latex' }];
        const closed = withGatedAreas({ resources, features: { [LATEX]: false } });
        expect(closed.resources.map(r => r.id)).toEqual(['cores', 'llm-rpm']);
        expect(withGatedAreas({ resources, features: { [LATEX]: true } }).resources).toHaveLength(4);
        expect(withGatedAreas({ resources }).resources).toHaveLength(4);
        expect(closed.budgetResources).toHaveLength(4);
        expect(withGatedAreas({ resources }).budgetResources).toHaveLength(4);
        expect(withGatedAreas(null)).toBe(null);
    });
});
