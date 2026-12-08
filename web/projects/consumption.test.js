import { describe, it, expect } from 'vitest';
import { autoApproveHeadroom, changeOutcome, consumptionFigures, exhaustedAbove, followMaxBudgets, freeAmount, isAutoCreated, isConsumption } from './util-project.jsx';
import { offerOf, quickStartWant } from './util-offers.js';

// Consumption resources (os-mgt-api accounting "consumption", llm-mtokens): a budget's limit bounds what the projects below consume in the window, grants may add up to more. What one gets at once is the limit per person alone, never what is left of the budget after the grants.

const TOKENS = { id: 'llm-mtokens', name: 'LLM tokens', kind: 'window', window: '30d', provider: 'aiaas', area: 'llm', accounting: 'consumption' };
const CORES = { id: 'cores', name: 'Cores' };

// A budget of 100 M tokens whose projects were promised 300 already, with 10 per person at once.
const budget = (extra = {}) => ({
    id: 'b_llm', name: 'Grundversorgung', status: 'approved', limit: { 'llm-mtokens': 100, cores: 10 },
    usage: { approved: { limit: { 'llm-mtokens': 300, cores: 10 } } },
    auto_approve: { per_requester_limit: { 'llm-mtokens': 10, cores: 2 } },
    ...extra,
});

describe('consumption resources', () => {
    it('are told by the accounting of the catalogue', () => {
        expect(isConsumption(TOKENS)).toBe(true);
        expect(isConsumption(CORES)).toBe(false);
        expect(isConsumption({ ...TOKENS, accounting: 'allocation' })).toBe(false);
    });

    it('leave the whole limit free, however much is promised; allocation resources the rest as before', () => {
        expect(freeAmount(budget(), TOKENS)).toBe(100);
        expect(freeAmount(budget(), CORES)).toBe(0);
    });

    it('give at once the limit per person, not what the grants leave of the budget', () => {
        expect(autoApproveHeadroom(budget(), [TOKENS, CORES], [])).toEqual({ 'llm-mtokens': 10, cores: 0 });
        // What the person holds from the budget in other projects still counts against their limit.
        const mine = [{ allocations: [{ budget_id: 'b_llm', status: 'approved', limit: { 'llm-mtokens': 4 } }] }];
        expect(autoApproveHeadroom(budget(), [TOKENS], mine)).toEqual({ 'llm-mtokens': 6 });
        expect(offerOf(budget(), [TOKENS], [])).toEqual({ 'llm-mtokens': { now: 10, ask: 100 } });
        expect(quickStartWant([budget()], [TOKENS], [])).toEqual({ 'llm-mtokens': 10 });
    });

    it('fit a manager\'s change against the limit, not against the room after the grants', () => {
        const node = { limit: { 'llm-mtokens': 10 }, termination_date: null };
        expect(changeOutcome({ node, budget: budget(), quota: { 'llm-mtokens': 90 }, resources: [TOKENS], manages: true })).toBe('direct');
        expect(changeOutcome({ node, budget: budget(), quota: { 'llm-mtokens': 120 }, resources: [TOKENS], manages: true })).toBe('refused');
    });

    it('count a budget as exhausted once its consumption reached its limit, never one passing on the limit above', () => {
        expect(consumptionFigures(budget({ subtree_in_use: { 'llm-mtokens': 40 } }), 'llm-mtokens')).toEqual({ used: 40, limit: 100, promised: 300, exhausted: false });
        expect(consumptionFigures(budget({ subtree_in_use: { 'llm-mtokens': 100 } }), 'llm-mtokens').exhausted).toBe(true);
        expect(consumptionFigures(budget({ subtree_in_use: { 'llm-mtokens': 100 }, inherits_limit: true }), 'llm-mtokens').exhausted).toBe(false);
        expect(consumptionFigures(budget({ limit: { 'llm-mtokens': -1 }, subtree_in_use: { 'llm-mtokens': 1000 } }), 'llm-mtokens').exhausted).toBe(false);
        expect(consumptionFigures(budget(), 'llm-mtokens').used).toBeUndefined();
    });

    it('find the exhausted budgets in view that pay for a project or stand above one that does', () => {
        const site = { id: 'b_site', name: 'Standort', limit: { 'llm-mtokens': 500 }, subtree_in_use: { 'llm-mtokens': 500 } };
        const course = budget({ parent_path: [{ id: 'b_site', name: 'Standort' }], subtree_in_use: { 'llm-mtokens': 20 } });
        const project = { allocations: [{ budget_id: 'b_llm', status: 'approved', limit: { 'llm-mtokens': 10 } }] };
        expect(exhaustedAbove(project, [course, site], [TOKENS]).map(e => e.budget.id)).toEqual(['b_site']);
        // An allocation given back, or one without tokens, is not stopped by it.
        expect(exhaustedAbove({ allocations: [{ ...project.allocations[0], status: 'released' }] }, [course, site], [TOKENS])).toEqual([]);
        expect(exhaustedAbove({ allocations: [{ budget_id: 'b_llm', status: 'approved', limit: { cores: 1 } }] }, [course, site], [TOKENS, CORES])).toEqual([]);
        // Nothing in view: nothing known.
        expect(exhaustedAbove(project, [], [TOKENS])).toEqual([]);
    });

    it('feed the hook "always the maximum" only from budgets with a limit per person that give one', () => {
        const pool = budget({ id: 'b_pool', auto_approve: { per_requester_limit: {} } });
        const coresOnly = budget({ id: 'b_cores', auto_approve: { per_requester_limit: { cores: 2 } } });
        const none = budget({ id: 'b_none', auto_approve: null });
        expect(followMaxBudgets([budget(), pool, coresOnly, none], [TOKENS, CORES]).map(b => b.id)).toEqual(['b_llm']);
    });

    it('mark the personal LLM project as created automatically', () => {
        expect(isAutoCreated({ auto_created: 'llm' })).toBe(true);
        expect(isAutoCreated({})).toBe(false);
    });
});
