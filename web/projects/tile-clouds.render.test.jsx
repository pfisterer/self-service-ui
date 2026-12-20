// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import i18n from '/i18n/index.js';
import { CAPS, renderView } from '/test/render-harness.jsx';

// The clouds.yaml on a cloud project's tile opens its dialog right there (the view's onAction), instead of going to the token page.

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

describe('the clouds.yaml on the tile', () => {
    it('asks the view for the clouds.yaml dialog of the project', async () => {
        const onAction = vi.fn();
        const node = project([alloc('1', 'ZWR')]);
        renderView(<ProjectTile node={node} ctx={{ ...ctx, clouds: true }} onAction={onAction} />, opts);
        fireEvent.click(await screen.findByRole('button', { name: i18n.t('projects.v2.action.clouds') }));
        expect(onAction).toHaveBeenCalledWith('clouds', node);
    });

    it('is not there where the viewer gets no credentials for the project', async () => {
        renderView(<ProjectTile node={project([alloc('1', 'ZWR')])} ctx={{ ...ctx, clouds: false }} onAction={() => {}} />, opts);
        expect(await screen.findByText('Mein LLM')).toBeTruthy();
        expect(screen.queryByRole('button', { name: i18n.t('projects.v2.action.clouds') })).toBeNull();
    });
});
