// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import i18n from '/i18n/index.js';
import { renderView } from '/test/render-harness.jsx';
import { QuickStartButton } from './component-quick-start.jsx';

// The quick start of the LaTeX area: the same dialog as for the other areas; left without a name, the project is called after the area.

vi.mock('/projects/api-nodes.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useNodesApi: () => globalThis.__testApi };
});

const COMPILE = { id: 'latex-compile-seconds', provider: 'latex', area: 'latex', kind: 'rate', default: 180, max: 600 };
const BUDGET = { id: 'b_latex', status: 'approved', limit: { 'latex-compile-seconds': 600, 'latex-ai': 1 }, usage: {}, auto_approve: { per_requester_limit: { 'latex-compile-seconds': 180, 'latex-ai': 1 } } };

afterEach(() => { cleanup(); delete globalThis.__testApi; });

describe('QuickStartButton (LaTeX)', () => {
    it('creates "LaTeX-Quickstart" with what the budget grants at once when no name is given', async () => {
        const createNode = vi.fn(async () => ({ id: 'p_new' }));
        const planSplit = vi.fn(async () => ({ parts: [{ budget_id: 'b_latex', auto_approved: { 'latex-compile-seconds': 180 } }] }));
        globalThis.__testApi = { planSplit, createNode };
        renderView(<QuickStartButton area="latex" budgets={[BUDGET]} scope={[COMPILE]} myProjects={[]} />);
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.quickStart.button') }));
        expect(await screen.findByPlaceholderText('LaTeX-Quickstart')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.quickStart.create') }));
        await waitFor(() => expect(createNode).toHaveBeenCalled());
        expect(planSplit).toHaveBeenCalledWith({ limit: { 'latex-compile-seconds': 180 }, budgetIds: ['b_latex'] });
        expect(createNode.mock.calls[0][0]).toMatchObject({ kind: 'project', name: 'LaTeX-Quickstart', start_when: 'now', allocations: [{ budget_id: 'b_latex', limit: { 'latex-compile-seconds': 180 } }] });
    });

    it('is not there where no budget grants anything at once', () => {
        globalThis.__testApi = {};
        renderView(<QuickStartButton area="latex" budgets={[{ ...BUDGET, auto_approve: null }]} scope={[COMPILE]} myProjects={[]} />);
        expect(screen.queryByRole('button', { name: i18n.t('projects.quickStart.button') })).toBeNull();
    });
});
