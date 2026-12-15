// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { fakeNodesApi, fixtureTree, renderView } from '/test/render-harness.jsx';
import i18n from '/i18n/index.js';

// The project pages of the services: heading "Projekte", no quick start on the LLM page while the personal LLM project is offered (it is the main action there), and the kind line only where a project is of several services or on the start page.

vi.mock('/projects/api-nodes.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useNodesApi: () => globalThis.__testApi };
});
vi.mock('/projects/cloud-status.jsx', () => ({
    useCloudStatus: () => ({ isRoot: true, pending: 0, hasBudgets: true, ready: true, refresh: () => {} }),
    CloudStatusProvider: ({ children }) => children,
}));
vi.mock('/projects/token-labels.jsx', () => ({
    useTokenLabels: () => ({ labelFor: (t) => t, loading: false }),
    tokenDisplay: (t) => t,
    tokenEmail: (t) => String(t).replace(/^user:/, ''),
    TokenLabelProvider: ({ children }) => children,
}));
vi.mock('/gpu/api-gpu.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useGpuApi: () => ({ listProjects: async () => [], listServers: async () => [] }) };
});
vi.mock('/features.js', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, llmEnabled: true };
});

const { MyProjectsView } = await import('/projects/view-my-projects.jsx');

const LLM = { id: 'llm-tokens', name: 'Tokens', unit: 'tokens', kind: 'window', window: '30d', provider: 'aiaas', area: 'llm' };
const WS = { id: 'ws-vcpu-hours', name: 'Workspace CPU', unit: 'vCPU h', kind: 'window', window: '30d', provider: 'aiaas', area: 'workspaces' };
const CONFIG = { resources: [LLM, WS], roles: ['member'], caps: [] };

// One project holding only LLM resources and one holding LLM and Workspaces.
async function setup({ offer, withProjects = true }) {
    const api = fakeNodesApi(fixtureTree());
    const { items } = await api.listMine();
    const base = { ...items.find(n => n.name === 'Mein Projekt'), pending: null, allocations: [] };
    const pure = { ...base, id: 'p_llm', name: 'Nur Sprachmodelle', limit: { 'llm-tokens': 1000 } };
    const mixed = { ...base, id: 'p_both', name: 'Beides', limit: { 'llm-tokens': 1000, 'ws-vcpu-hours': 100 } };
    api.listMine = async () => (withProjects ? { items: [pure, mixed], total: 2 } : { items: [], total: 0 });
    // Budgets in reach that give both services at once, so the quick starts have something to start.
    const budget = { id: 'b_ai', kind: 'budget', status: 'approved', name: 'KI', limit: { 'llm-tokens': 100000, 'ws-vcpu-hours': 1000 }, usage: {}, auto_approve: { per_requester_limit: { 'llm-tokens': 1000, 'ws-vcpu-hours': 100 } } };
    api.listEligibleForMe = async () => ({ items: [budget], total: 1 });
    api.getLlmAutoProject = async () => ({ declined: false, offer });
    globalThis.__testApi = api;
}

const kindLine = () => i18n.t('projects.v2.kind.llm');
const filled = (name) => screen.getByRole('button', { name }).getAttribute('data-variant');

afterEach(() => { cleanup(); delete globalThis.__testApi; });

describe('the project pages of the services', () => {
    it('LLM without projects: heading Projekte, no quick start while the personal LLM project is offered, its button filled and the new-project button not', async () => {
        await setup({ offer: true, withProjects: false });
        renderView(<MyProjectsView area="llm" />, { config: CONFIG });
        expect(await screen.findByRole('heading', { name: i18n.t('projects.v2.heading_service') })).toBeDefined();
        const create = await screen.findByRole('button', { name: i18n.t('projects.llmAutoProject.create') });
        expect(create.getAttribute('data-variant')).toBe('filled');
        expect(filled(i18n.t('projects.kind.llmProject'))).not.toBe('filled');
        expect(screen.queryByRole('button', { name: i18n.t('projects.quickStart.button') })).toBeNull();
        expect(screen.queryByText(i18n.t('projects.v2.headingHint'))).toBeNull();
    });

    it('LLM without an offer (a personal project exists) has no quick start either and a filled new-project button; Workspaces keeps its quick start', async () => {
        await setup({ offer: false });
        const api = globalThis.__testApi;
        api.getLlmAutoProject = async () => ({ declined: false, offer: true, project: { id: 'p_llm', name: 'Nur Sprachmodelle' } });
        const { unmount } = renderView(<MyProjectsView area="llm" />, { config: CONFIG });
        await screen.findByText('Nur Sprachmodelle');
        await waitFor(() => expect(api.getLlmAutoProject).toBeDefined());
        expect(screen.queryByRole('button', { name: i18n.t('projects.quickStart.button') })).toBeNull();
        expect(filled(i18n.t('projects.kind.llmProject'))).toBe('filled');
        unmount();
        renderView(<MyProjectsView area="workspaces" />, { config: CONFIG });
        await screen.findByText('Beides');
        expect(await screen.findByRole('button', { name: i18n.t('projects.quickStart.button') })).toBeDefined();
        expect(screen.getByRole('heading', { name: i18n.t('projects.v2.heading_service') })).toBeDefined();
    });

    it('the kind line is gone for a pure LLM project on the LLM page, kept for a project of several services and on the start page', async () => {
        await setup({ offer: false });
        const { unmount } = renderView(<MyProjectsView area="llm" />, { config: CONFIG });
        await screen.findByText('Nur Sprachmodelle');
        // Only the mixed project carries it (as "Sprachmodell · Workspace").
        await waitFor(() => expect(screen.getAllByText(new RegExp(kindLine()))).toHaveLength(1));
        unmount();
        renderView(<MyProjectsView area="all" />, { config: CONFIG });
        await screen.findByText('Nur Sprachmodelle');
        expect(screen.getAllByText(new RegExp(kindLine()))).toHaveLength(2);
        expect(screen.getByRole('heading', { name: i18n.t('projects.v2.heading_all') })).toBeDefined();
    });
});
