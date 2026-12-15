// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, screen, within, waitFor } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { fakeNodesApi, renderView } from '/test/render-harness.jsx';

// The app's routes as the browser mounts them, right after a page load: nothing waits for a gate any more. A notification mail's link /projects?project=<id> lands on the project's service page with its side panel open, and a reload on /admin/... or /latex/access shows the page, never "not found", while the cloud status is still being asked.

vi.mock('/features.js', async (importOriginal) => ({ ...(await importOriginal()), cloudProjectsEnabled: true, groupsEnabled: true }));
vi.mock('/projects/api-nodes.jsx', async (importOriginal) => ({ ...(await importOriginal()), useNodesApi: () => globalThis.__nodesApi }));
// The status as it is right after a page load: nothing answered yet.
vi.mock('/projects/cloud-status.jsx', () => ({
    useCloudStatus: () => ({ isRoot: false, pending: 0, hasBudgets: false, canRequestBudgets: false, offered: [], ready: false, refresh: () => {} }),
    CloudStatusProvider: ({ children }) => children,
}));
vi.mock('/projects/token-labels.jsx', () => ({
    useTokenLabels: () => ({ labelFor: (t) => t, loading: false }),
    tokenDisplay: (t) => t,
    tokenEmail: (t) => String(t).replace(/^user:/, ''),
    TokenLabelProvider: ({ children }) => children,
}));
vi.mock('/projects/component-assistant.jsx', () => ({ AssistantPanel: () => null }));
vi.mock('/gpu/api-gpu.jsx', async (importOriginal) => ({ ...(await importOriginal()), useGpuApi: () => ({ listProjects: async () => [], listServers: async () => [] }) }));

const { AppRoutes } = await import('/app-routes.jsx');

// The harness's config has no features at all, as an API without gates answers.
function renderAt(path) {
    const memory = memoryLocation({ path, record: true });
    const view = renderView(<Router hook={memory.hook}><AppRoutes /></Router>);
    return { ...view, memory };
}

afterEach(() => { cleanup(); delete globalThis.__nodesApi; });

describe('the app routes right after a page load', () => {
    it('sends /projects?project= to the project on its service page and opens its side panel', async () => {
        globalThis.__nodesApi = fakeNodesApi();
        const { memory } = renderAt('/projects?project=p_1');
        const dialog = await screen.findByRole('dialog', {}, { timeout: 3000 });
        expect(within(dialog).getAllByText('Mein Projekt').length).toBeGreaterThan(0);
        expect(memory.history.at(-1)).toBe('/cloud/projects?project=p_1');
    });

    it('sends /projects?budget= to the budget under Verwaltung', async () => {
        globalThis.__nodesApi = fakeNodesApi();
        const { memory } = renderAt('/projects?budget=b_ma');
        await waitFor(() => expect(memory.history.at(-1)).toBe('/admin/budgets/b_ma'));
        expect(screen.queryByText(/404/)).toBeNull();
    });

    it('shows /admin/budgets on a reload while the status is still pending, not "not found"', async () => {
        globalThis.__nodesApi = fakeNodesApi();
        const { memory } = renderAt('/admin/budgets');
        expect((await screen.findAllByText('Organization Root')).length).toBeGreaterThan(0);
        expect(screen.queryByText(/404|nicht gefunden|not found/i)).toBeNull();
        expect(memory.history).toEqual(['/admin/budgets']);
    });

    it('shows /latex/access on a reload directly, not "not found" and without a redirect', async () => {
        globalThis.__nodesApi = fakeNodesApi();
        const { memory } = renderAt('/latex/access');
        expect(await screen.findByText('LaTeX', { selector: 'h2' })).toBeTruthy();
        expect(screen.queryByText(/404|nicht gefunden|not found/i)).toBeNull();
        expect(memory.history).toEqual(['/latex/access']);
    });

    it('has no top-level /budgets and /groups any more', async () => {
        globalThis.__nodesApi = fakeNodesApi();
        renderAt('/budgets');
        expect(await screen.findByText(/404/)).toBeTruthy();
        cleanup();
        renderAt('/groups');
        expect(await screen.findByText(/404/)).toBeTruthy();
    });
});
