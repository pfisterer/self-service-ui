// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { CAPS, renderView } from '/test/render-harness.jsx';
import i18n from '/i18n/index.js';

// Rates (limits per minute) are read in the project's dialog only: the tile shows none, and not an empty bar area when only rates are granted. Amounts from 1000 on carry the thousands separator.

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
// Without the AI service there are no keys to show: the primary action is "Bearbeiten", the rest in "Mehr".
vi.mock('/ai-areas.jsx', () => ({ useAiAreasVisible: () => ({ llm: {}, workspaces: null, llmArea: null, anyVisible: false }) }));

const { ProjectTile } = await import('/projects/project-tile.jsx');
const { NodeInspectModal } = await import('/projects/modal-inspect.jsx');

afterEach(cleanup);

const RESOURCES = [
    { id: 'llm-mtokens', name: 'LLM tokens', unit: 'M tokens', kind: 'window', window: '30d', provider: 'aiaas', area: 'llm' },
    { id: 'llm-rpm', name: 'LLM requests per minute', unit: 'requests/min', kind: 'rate', provider: 'aiaas', area: 'llm' },
    { id: 'llm-tpm', name: 'LLM tokens per minute', unit: 'tokens/min', kind: 'rate', provider: 'aiaas', area: 'llm' },
];
const CONFIG = { resources: RESOURCES, roles: ['member'], caps: CAPS };
const RATES = { 'llm-rpm': 500, 'llm-tpm': 5000000 };
const project = (limit) => ({
    id: 'p_llm', kind: 'project', status: 'approved', name: 'Kurs mit Sprachmodell', owner: 'user:owner@example.org', limit,
    allocations: [{ id: 'a_1', budget_id: 'b_1', budget_name: 'Kursbudget', status: 'approved', limit, revision: 1 }],
    funding_budget_ids: ['b_1'], authorized_users: [], created_at: '2026-11-01T10:00:00Z', termination_date: '2027-03-31',
});
const ctx = { resources: RESOURCES, filter: 'all', perspective: 'owner' };
const opts = { config: CONFIG, user: { profile: { email: 'owner@example.org' } } };

describe('rates', () => {
    it('stay off the tile of a project that has a token pool too', async () => {
        renderView(<ProjectTile node={project({ 'llm-mtokens': 100, ...RATES })} ctx={ctx} onAction={() => {}} />, opts);
        expect(await screen.findByText('Kurs mit Sprachmodell')).toBeTruthy();
        expect(screen.getByText(/100/)).toBeTruthy();
        expect(screen.queryByText(/500/)).toBeNull();
        expect(screen.queryByText(/5[.,]000[.,]000/)).toBeNull();
    });

    it('leave a tile without bars and without a "no resources" line when they are all that is granted', async () => {
        const { container } = renderView(<ProjectTile node={project(RATES)} ctx={ctx} onAction={() => {}} />, opts);
        expect(await screen.findByText('Kurs mit Sprachmodell')).toBeTruthy();
        expect(container.querySelectorAll('[role="progressbar"]').length).toBe(0);
        expect(screen.queryByText(/500/)).toBeNull();
        expect(screen.queryByText(i18n.t('projects.v2.nothingYet'))).toBeNull();
    });

    it('are listed in the project\'s dialog, with the thousands separator', async () => {
        renderView(<NodeInspectModal opened node={project({ 'llm-mtokens': 100, ...RATES })} resources={RESOURCES} initialTab="resources" onClose={() => {}} />, opts);
        expect((await screen.findAllByText(/500/)).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/5[.,]000[.,]000/).length).toBeGreaterThan(0);
    });
});
