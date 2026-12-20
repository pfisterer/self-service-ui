// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { CAPS, renderView } from '/test/render-harness.jsx';

// The tile keeps to facts: no purpose (the project's dialog has it), consumption as "x of y" (the test runs in English), the budget named as such with its path on hover.

vi.mock('/projects/cloud-status.jsx', () => ({
    useCloudStatus: () => ({ isRoot: false, pending: 0, hasBudgets: false, ready: true, offered: [], refresh: () => {} }),
    CloudStatusProvider: ({ children }) => children,
}));
vi.mock('/projects/token-labels.jsx', () => ({
    useTokenLabels: () => ({ labelFor: (t) => t, loading: false }),
    tokenDisplay: (t) => t,
    tokenEmail: (t) => String(t).replace(/^user:/, ''),
    TokenLabelProvider: ({ children }) => children,
}));
vi.mock('/ai-areas.jsx', () => ({ useAiAreasVisible: () => ({ llm: {}, workspaces: null, llmArea: null, anyVisible: false }) }));

const { ProjectTile } = await import('/projects/project-tile.jsx');
const { NodeInspectModal } = await import('/projects/modal-inspect.jsx');

afterEach(cleanup);

const RESOURCES = [{ id: 'llm-mtokens', name: 'LLM tokens', unit: 'M tokens', kind: 'window', window: '30d', provider: 'aiaas', area: 'llm' }];
const CONFIG = { resources: RESOURCES, roles: ['member'], caps: CAPS };
const REASON = 'LLM-Teil von „Lab/AI-Testprojekt“';
const alloc = (id, name, path) => ({ id, budget_id: `b_${id}`, budget_name: name, budget_path: path, status: 'approved', limit: { 'llm-mtokens': 300 }, revision: 1 });
const project = (allocations, extra = {}) => ({
    id: 'p_llm', kind: 'project', status: 'approved', name: 'Mein LLM', reason: REASON, owner: 'user:owner@example.org', limit: { 'llm-mtokens': 300 },
    allocations, funding_budget_ids: allocations.map(a => a.budget_id), authorized_users: [], created_at: '2026-11-01T10:00:00Z', termination_date: '2027-03-31', ...extra,
});
const ctx = { resources: RESOURCES, filter: 'all', perspective: 'owner' };
const opts = { config: CONFIG, user: { profile: { email: 'owner@example.org' } } };
const tile = (node) => renderView(<ProjectTile node={node} ctx={ctx} onAction={() => {}} />, opts);

describe('tile facts', () => {
    it('leaves the purpose to the project\'s dialog', async () => {
        const node = project([alloc('1', 'ZWR', [{ id: 'dhbw', name: 'DHBW' }, { id: 'zwr', name: 'ZWR' }])]);
        tile(node);
        expect(await screen.findByText('Mein LLM')).toBeTruthy();
        expect(screen.queryByText(REASON)).toBeNull();
        cleanup();
        renderView(<NodeInspectModal opened node={node} resources={RESOURCES} onClose={() => {}} />, opts);
        expect((await screen.findAllByText(REASON)).length).toBeGreaterThan(0);
    });

    it('reads a measured bar as "x of y"', async () => {
        const node = project([alloc('1', 'ZWR')], { bindings: { b: { in_use: { 'llm-mtokens': 3 } } } });
        const { container } = tile(node);
        expect(await screen.findByText('Mein LLM')).toBeTruthy();
        const text = container.textContent;
        expect(text).toMatch(/3 of 300 M tokens/);
        expect(text).not.toMatch(/3 \/ 300/);
    });

    it('names one budget, or several', async () => {
        tile(project([alloc('1', 'ZWR')]));
        expect(await screen.findByText(/Budget ZWR/)).toBeTruthy();
        cleanup();
        tile(project([alloc('1', 'A'), alloc('2', 'B')]));
        expect(await screen.findByText(/Budgets A \+ B/)).toBeTruthy();
    });

    it('shows the budget path on hover', async () => {
        tile(project([alloc('1', 'ZWR', [{ id: 'dhbw', name: 'DHBW' }, { id: 'zwr', name: 'ZWR' }])]));
        const budget = await screen.findByText(/Budget ZWR/);
        fireEvent.mouseEnter(budget);
        expect(await screen.findByText('DHBW › ZWR')).toBeTruthy();
    });

    it('puts each budget path on a line of its own, and falls back to the name without a path', async () => {
        tile(project([alloc('1', 'ZWR', [{ id: 'dhbw', name: 'DHBW' }, { id: 'zwr', name: 'ZWR' }]), alloc('2', 'Lab', [{ id: 'dhbw', name: 'DHBW' }, { id: 'lab', name: 'Lab' }]), alloc('3', 'Ohne')]));
        fireEvent.mouseEnter(await screen.findByText(/Budgets ZWR \+ Lab \+ Ohne/));
        const first = await screen.findByText('DHBW › ZWR');
        const second = screen.getByText('DHBW › Lab');
        expect(first).not.toBe(second);
        expect(first.parentElement).toBe(second.parentElement);
        expect(screen.getAllByText('Ohne').some(el => el.parentElement === first.parentElement)).toBe(true);
    });
});
