// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { CAPS, renderView } from '/test/render-harness.jsx';
import i18n from '/i18n/index.js';

// An LLM project: "Modelle und Grenzen" in the tile's "Mehr" opens the edit dialog on the LLM resources, and the project's dialog shows the caps its budgets set, read-only.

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
    { id: 'ws-vcpu-hours', name: 'vCPU-Stunden', provider: 'aiaas', area: 'workspaces', kind: 'window', window: '30d' },
    { id: 'llm-mtokens', name: 'LLM tokens', unit: 'M tokens', kind: 'window', window: '30d', provider: 'aiaas', area: 'llm' },
    { id: 'llm-rpm', name: 'LLM requests per minute', provider: 'aiaas', area: 'llm' },
];
const CONFIG = { resources: RESOURCES, roles: ['member'], caps: CAPS };

const project = (extra = {}) => ({
    id: 'p_llm', kind: 'project', status: 'approved', name: 'Kurs mit Sprachmodell', owner: 'user:owner@example.org',
    limit: { 'ws-vcpu-hours': 100, 'llm-mtokens': 10, 'llm-rpm': 30 },
    allocations: [{ id: 'a_1', budget_id: 'b_1', budget_name: 'Kursbudget', status: 'approved', limit: { 'ws-vcpu-hours': 100, 'llm-mtokens': 10, 'llm-rpm': 30 }, revision: 1 }],
    funding_budget_ids: ['b_1'], authorized_users: [], created_at: '2026-11-01T10:00:00Z', termination_date: '2027-03-31',
    inherited_caps: { 'release-gpu-max-hours': 4, 'batch-jobs-per-person': 2, 'batch-max-hours': 8 },
    ...extra,
});

const OPTS = { config: CONFIG, user: { profile: { email: 'owner@example.org' } } };

function renderTile(node, perspective = 'owner', ctx = { resources: RESOURCES, filter: 'all' }) {
    const onAction = vi.fn();
    renderView(<ProjectTile node={node} ctx={{ ...ctx, perspective }} onAction={onAction} />, OPTS);
    return onAction;
}

const renderDialog = (node) => renderView(<NodeInspectModal opened node={node} resources={RESOURCES} onClose={() => {}} />, OPTS);

describe('an LLM project', () => {
    it('offers "Modelle und Grenzen" in the tile\'s "Mehr", opening the edit dialog on the LLM resources', async () => {
        const onAction = renderTile(project());
        fireEvent.click(await screen.findByRole('button', { name: i18n.t('projects.v2.more') }));
        fireEvent.click(await screen.findByText(i18n.t('projects.v2.action.limits')));
        expect(onAction).toHaveBeenCalledWith('change', expect.objectContaining({ id: 'p_llm' }), 'resources-llm');
    });

    it('offers "Modelle und Grenzen" also on a page filtered to another kind, which only knows that kind\'s resources', async () => {
        const workspaces = RESOURCES.filter(r => r.area === 'workspaces');
        renderTile(project(), 'owner', { resources: workspaces, allResources: RESOURCES, filter: 'workspaces' });
        fireEvent.click(await screen.findByRole('button', { name: i18n.t('projects.v2.more') }));
        expect(await screen.findByText(i18n.t('projects.v2.action.limits'))).toBeTruthy();
    });

    it('shows the caps of its budgets on the Details tab of its dialog, by group', async () => {
        renderDialog(project());
        expect(await screen.findByText(i18n.t('projects.v2.limits'))).toBeTruthy();
        expect(screen.getByText(i18n.t('projects.caps.group.batch-jobs.title', { defaultValue: 'Batch jobs' }))).toBeTruthy();
        expect(screen.getByText(/8 h/)).toBeTruthy();
    });

    it('shows a member the caps too, and the tile offers no way to change them', async () => {
        const node = project({ viewer_relation: 'member', members_hidden: 3 });
        renderDialog(node);
        expect(await screen.findByText(i18n.t('projects.v2.limits'))).toBeTruthy();
        cleanup();
        renderTile(node, 'member');
        expect(await screen.findByText('Kurs mit Sprachmodell')).toBeTruthy();
        const more = screen.queryByRole('button', { name: i18n.t('projects.v2.more') });
        if (more) fireEvent.click(more);
        expect(screen.queryByText(i18n.t('projects.v2.action.limits'))).toBeNull();
    });
});
