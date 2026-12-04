// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import '/test/jsdom-stubs.js';
import { latexArea, overleafAccess } from './latex-area.jsx';

const COMPILE = { id: 'latex-compile-seconds', provider: 'latex', area: 'latex', kind: 'rate', default: 180, max: 600 };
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

describe('overleafAccess', () => {
    const budget = (limit, scope, status = 'approved') => ({ kind: 'budget', status, limit, available_resources: scope });

    it('is null without a budget offering compile time', () => {
        expect(overleafAccess([], RES)).toBeNull();
        expect(overleafAccess([budget({ cores: 4 }, ['cores'])], RES)).toBeNull();
        expect(overleafAccess([budget({ 'latex-compile-seconds': 0, 'latex-ai': 1 }, ['latex-ai'])], RES)).toBeNull();
        expect(overleafAccess([budget({ 'latex-ai': 1 }, ['latex-ai'])], RES)).toBeNull();
    });

    it('takes the most generous budget, the AI from any of them', () => {
        const got = overleafAccess([budget({ 'latex-compile-seconds': 120 }, ['latex-compile-seconds']), budget({ 'latex-compile-seconds': 300, 'latex-ai': 0 }, ['latex-compile-seconds']), budget({ 'latex-ai': 1 }, ['latex-ai'])], RES);
        expect(got).toEqual({ compileSeconds: 300, ai: true });
        expect(overleafAccess([budget({ 'latex-compile-seconds': 240, 'latex-ai': 0 }, ['latex-compile-seconds'])], RES)).toEqual({ compileSeconds: 240, ai: false });
    });

    it('reads unlimited, and the root naming nothing, as the catalogue max, and caps above it', () => {
        expect(overleafAccess([budget({ 'latex-compile-seconds': -1, 'latex-ai': -1 }, ['latex-compile-seconds', 'latex-ai'])], RES)).toEqual({ compileSeconds: 600, ai: true });
        expect(overleafAccess([{ ...budget({ cores: -1 }, ['cores', 'latex-compile-seconds', 'latex-ai']), id: 'root' }], RES)).toEqual({ compileSeconds: 600, ai: true });
        expect(overleafAccess([budget({ 'latex-compile-seconds': 900 }, ['latex-compile-seconds'])], RES)).toEqual({ compileSeconds: 600, ai: false });
    });

    it('reads a missing key of a budget with its own limit as 0, also without available_resources (older server)', () => {
        expect(overleafAccess([budget({ cores: 4 }, undefined)], RES)).toBeNull();
        expect(overleafAccess([budget({ cores: 4 }, ['cores', 'latex-compile-seconds'])], RES)).toBeNull();
    });

    it('counts only approved budgets, and nothing where the gate took the LaTeX resources out', () => {
        expect(overleafAccess([budget({ 'latex-compile-seconds': 300 }, ['latex-compile-seconds'], 'pending')], RES)).toBeNull();
        expect(overleafAccess([budget({ 'latex-compile-seconds': 300 }, ['latex-compile-seconds'])], [CORES])).toBeNull();
    });
});
