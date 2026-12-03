// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '/test/jsdom-stubs.js';
import { latexArea } from './latex-area.jsx';

const COMPILE = { id: 'latex-compile-seconds', provider: 'latex', area: 'latex', kind: 'rate', default: 180 };
const AI = { id: 'latex-ai', provider: 'latex', area: 'latex', kind: 'bool', default: 1 };
const CORES = { id: 'cores' };
const RES = [CORES, COMPILE, AI];

describe('latexArea', () => {
    it('is "member" with a project holding LaTeX resources', () => {
        expect(latexArea({ resources: RES, mine: [{ status: 'approved', limit: { 'latex-compile-seconds': 180 } }] })).toBe('member');
        expect(latexArea({ resources: RES, mine: [{ status: 'approved', limit: { 'latex-ai': 1 } }] })).toBe('member');
    });

    it('is "offer" without such a project where a budget in reach offers LaTeX, else hidden', () => {
        const mine = [{ status: 'approved', limit: { cores: 4 } }];
        expect(latexArea({ resources: RES, mine, offered: ['cloud', 'latex'] })).toBe('offer');
        expect(latexArea({ resources: RES, mine, offered: ['cloud'] })).toBeNull();
    });

    it('does not count a project that is given back', () => {
        expect(latexArea({ resources: RES, mine: [{ status: 'released', limit: { 'latex-compile-seconds': 180 } }] })).toBeNull();
    });

    it('shows nothing where the catalogue has no LaTeX resources', () => {
        expect(latexArea({ resources: [CORES], mine: [{ status: 'approved', limit: { 'latex-compile-seconds': 180 } }], offered: ['latex'] })).toBeNull();
        expect(latexArea()).toBeNull();
    });
});
