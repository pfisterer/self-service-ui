// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import i18n from '/i18n/index.js';
import { renderView } from '/test/render-harness.jsx';
import { QuickStartButton } from './component-quick-start.jsx';

// The quick start of an area (here Cloud; LaTeX has none any more, its access comes from the budgets): one confirmation, a project with what the budgets grant at once; left without a name, the project is called after the area, and it then opens in the area's list.

vi.mock('/projects/api-nodes.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useNodesApi: () => globalThis.__testApi };
});

const CORES = { id: 'cores', name: 'Cores', area: 'cloud', default: 4, min: 1, max: 64 };
const BUDGET = { id: 'b_cloud', status: 'approved', limit: { cores: 32 }, usage: {}, auto_approve: { per_requester_limit: { cores: 8 } } };

afterEach(() => { cleanup(); delete globalThis.__testApi; window.history.replaceState(null, '', '/'); });

describe('QuickStartButton (Cloud)', () => {
    it('creates "Cloud-Quickstart" with what the budget grants at once when no name is given, and opens it in the list', async () => {
        const createNode = vi.fn(async () => ({ id: 'p_new' }));
        const planSplit = vi.fn(async () => ({ parts: [{ budget_id: 'b_cloud', limit: { cores: 8 }, auto_approved: { cores: 8 } }] }));
        globalThis.__testApi = { planSplit, createNode };
        renderView(<QuickStartButton area="cloud" budgets={[BUDGET]} scope={[CORES]} myProjects={[]} />);
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.quickStart.button') }));
        expect(await screen.findByPlaceholderText('Cloud-Quickstart')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.quickStart.create') }));
        await waitFor(() => expect(createNode).toHaveBeenCalled());
        expect(planSplit).toHaveBeenCalledWith({ limit: { cores: 8 }, budgetIds: ['b_cloud'] });
        expect(createNode.mock.calls[0][0]).toMatchObject({ kind: 'project', name: 'Cloud-Quickstart', start_when: 'now', allocations: [{ budget_id: 'b_cloud', limit: { cores: 8 } }] });
        await waitFor(() => expect(window.location.pathname + window.location.search).toBe('/cloud/projects?project=p_new'));
    });

    it('is not there where no budget grants anything at once', () => {
        globalThis.__testApi = {};
        renderView(<QuickStartButton area="cloud" budgets={[{ ...BUDGET, auto_approve: null }]} scope={[CORES]} myProjects={[]} />);
        expect(screen.queryByRole('button', { name: i18n.t('projects.quickStart.button') })).toBeNull();
    });
});
