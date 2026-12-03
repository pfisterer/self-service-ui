import { describe, expect, it } from 'vitest';
import { autoApproveHeadroom, changeOutcome, freeAmount, headroomExhaustedBy, projectNeed, requestOutcome } from './util-project.jsx';
import { offerOf, offerTotals, quickStartAllocations, quickStartWant } from './util-offers.js';

// A count (tokens) and a rate (requests per minute, a cap per project) as the catalogue sends them.
const tokens = { id: 'llm-mtokens', kind: 'window', window: '30d' };
const rpm = { id: 'llm-rpm', kind: 'rate' };
const resources = [tokens, rpm];

// The budget of the report (03.12.2026): 986 M tokens free of 1000, 60 requests per minute, each person 10 M and 60 at once.
const budget = {
    id: 'b', status: 'approved', limit: { 'llm-mtokens': 1000, 'llm-rpm': 60 },
    usage: { approved: { limit: { 'llm-mtokens': 14 } } },
    auto_approve: { per_requester_limit: { 'llm-mtokens': 10, 'llm-rpm': 60 } },
};
const mine = (rate) => [{ allocations: [{ budget_id: 'b', status: 'approved', limit: { 'llm-mtokens': 4, 'llm-rpm': rate } }] }];

describe('rates are caps per project', () => {
    it('a rate is never used up', () => {
        expect(freeAmount(budget, rpm)).toBe(60);
        expect(freeAmount(budget, tokens)).toBe(986);
    });
    it('the person gets the full rate in every project', () => {
        expect(autoApproveHeadroom(budget, resources, mine(60))).toEqual({ 'llm-mtokens': 6, 'llm-rpm': 60 });
        expect(requestOutcome({ budget, quota: { 'llm-mtokens': 5, 'llm-rpm': 60 }, resources, myProjects: mine(60) })).toBe('instant');
        expect(requestOutcome({ budget, quota: { 'llm-mtokens': 5, 'llm-rpm': 61 }, resources, myProjects: [] })).toBe('approval');
    });
    it('a rate does not exhaust a share', () => {
        const used = [{ allocations: [{ budget_id: 'b', status: 'approved', limit: { 'llm-mtokens': 10, 'llm-rpm': 60 } }] }];
        expect(headroomExhaustedBy(budget, resources, used)).toBe('share');
    });
    it('a growing rate is checked whole', () => {
        const node = { status: 'approved', limit: { 'llm-mtokens': 1, 'llm-rpm': 50 } };
        expect(changeOutcome({ node, budget, quota: { 'llm-mtokens': 1, 'llm-rpm': 70 }, resources, myProjects: [] })).toBe('approval');
        expect(changeOutcome({ node, budget, quota: { 'llm-mtokens': 1, 'llm-rpm': 60 }, resources, myProjects: [] })).toBe('instant');
        expect(projectNeed({ isChange: true, node, quota: { 'llm-rpm': 70 }, resources })).toEqual({ 'llm-rpm': 70 });
    });
    it('My Resources shows the rate once, not added over budgets', () => {
        expect(offerOf(budget, resources, [])['llm-rpm']).toEqual({ now: 60, ask: 60 });
        const other = { ...budget, id: 'c', limit: { 'llm-mtokens': 100, 'llm-rpm': 30 }, usage: {}, auto_approve: { per_requester_limit: { 'llm-mtokens': 5, 'llm-rpm': 30 } } };
        expect(offerTotals([budget, other], resources, [])['llm-rpm']).toEqual({ now: 60, ask: 60 });
        expect(offerTotals([budget, other], resources, [])['llm-mtokens'].now).toBe(15);
    });
});


describe('quick start', () => {
    const pool = { id: 'p', status: 'approved', limit: { 'llm-mtokens': 500, 'llm-rpm': 100 }, usage: {}, auto_approve: {} };
    it('takes the person share of every instant budget, from a pool only the defaults', () => {
        const scoped = [{ ...tokens, default: 2 }, { ...rpm, default: 60 }];
        expect(quickStartWant([budget, pool, { ...budget, id: 'x', auto_approve: null }], scoped, mine(60))).toEqual({ 'llm-mtokens': 8, 'llm-rpm': 60 });
    });
    it('gives a LaTeX project the compile time a budget grants at once; the AI in the editor is an availability and comes with its default', () => {
        const compile = { id: 'latex-compile-seconds', kind: 'rate', area: 'latex', default: 180, max: 600 };
        const ai = { id: 'latex-ai', kind: 'bool', area: 'latex', default: 1 };
        const latex = { id: 'l', status: 'approved', limit: { 'latex-compile-seconds': 300, 'latex-ai': 1 }, usage: {}, auto_approve: { per_requester_limit: { 'latex-compile-seconds': 240, 'latex-ai': 1 } } };
        const latexPool = { id: 'lp', status: 'approved', limit: { 'latex-compile-seconds': 600 }, usage: {}, auto_approve: {} };
        expect(quickStartWant([latex], [compile, ai], [])).toEqual({ 'latex-compile-seconds': 240 });
        // A rate is not added up over budgets, and a pool gives only the default.
        expect(quickStartWant([latex, latexPool], [compile], [])).toEqual({ 'latex-compile-seconds': 240 });
        expect(quickStartWant([latexPool], [compile], [])).toEqual({ 'latex-compile-seconds': 180 });
        // "Meine Ressourcen": the largest rate one budget gives at once (the pool's room), not a sum.
        expect(offerTotals([latex, latexPool], [compile], [])['latex-compile-seconds']).toEqual({ now: 600, ask: 600 });
        expect(offerTotals([latex, { ...latex, id: 'l2' }], [compile], [])['latex-compile-seconds']).toEqual({ now: 240, ask: 300 });
    });
    it('creates only what is granted at once', () => {
        const plan = { parts: [{ budget_id: 'b', limit: { a: 5, b: 1 }, auto_approved: { a: 5 }, termination_date: '2027-01-01' }, { budget_id: 'c', limit: { a: 3 }, auto_approved: {} }] };
        expect(quickStartAllocations(plan)).toEqual([{ budget_id: 'b', limit: { a: 5 }, termination_date: '2027-01-01' }]);
    });
});
