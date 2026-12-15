// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import i18n from '/i18n/index.js';
import { fakeNodesApi, renderView } from '/test/render-harness.jsx';
import { projectKeys } from '/projects/query-keys.js';

// The LaTeX card of the start page: no way to LaTeX projects any more, but whether the budgets give access to Overleaf, and the button that opens it; whoever has no access gets no card.

vi.mock('/features.js', async (importOriginal) => ({ ...(await importOriginal()), cloudProjectsEnabled: true, llmEnabled: true, overleafUrl: 'https://overleaf.example.org' }));
vi.mock('/projects/cloud-status.jsx', () => ({
    useCloudStatus: () => globalThis.__cloudStatus ?? { isRoot: false, pending: 0, hasBudgets: false, canRequestBudgets: false, offered: [], uiV2: false, ready: true, refresh: () => {} },
    CloudStatusProvider: ({ children }) => children,
}));
vi.mock('/projects/token-labels.jsx', () => ({
    useTokenLabels: () => ({ labelFor: (t) => t, loading: false }),
    tokenDisplay: (t) => t,
    tokenEmail: (t) => String(t).replace(/^user:/, ''),
    TokenLabelProvider: ({ children }) => children,
}));
vi.mock('/gpu/api-gpu.jsx', async (importOriginal) => ({ ...(await importOriginal()), useGpuApi: () => globalThis.__gpuApi ?? { listProjects: async () => [] } }));
vi.mock('/projects/api-nodes.jsx', async (importOriginal) => ({ ...(await importOriginal()), useNodesApi: () => globalThis.__nodesApi }));

const { Home } = await import('/home/home.jsx');

const COMPILE = { id: 'latex-compile-seconds', provider: 'latex', area: 'latex', kind: 'rate', default: 180, max: 600 };
const AI = { id: 'latex-ai', provider: 'latex', area: 'latex', kind: 'bool', default: 1 };
const CORES = { id: 'cores', name: 'Cores', default: 4, min: 1, max: 64 };
const BUDGET = { id: 'b_kurs', kind: 'budget', status: 'approved', limit: { 'latex-compile-seconds': 240, 'latex-ai': 1 }, available_resources: ['latex-compile-seconds', 'latex-ai'], auto_approve: {} };

const api = ({ resources = [CORES, COMPILE, AI], eligible = [] } = {}) => ({
    getConfig: async () => ({ resources, roles: [] }),
    listEligibleForMe: async () => ({ items: eligible, total: eligible.length }),
});

afterEach(() => { cleanup(); delete globalThis.__nodesApi; delete globalThis.__cloudStatus; delete globalThis.__gpuApi; });

describe('Home (LaTeX)', () => {
    it('shows the access and opens Overleaf in a new tab', async () => {
        globalThis.__nodesApi = api({ eligible: [BUDGET] });
        renderView(<Home />);
        expect(await screen.findByText(i18n.t('projects.overleafAccess.lineAi', { seconds: 240 }))).toBeTruthy();
        const open = screen.getByRole('link', { name: i18n.t('projects.overleafAccess.open') });
        expect(open.getAttribute('href')).toBe('https://overleaf.example.org');
        expect(open.getAttribute('target')).toBe('_blank');
    });

    it('has no LaTeX card for whoever has no access', async () => {
        globalThis.__nodesApi = api({ eligible: [{ ...BUDGET, auto_approve: undefined }] });
        const { client } = renderView(<Home />);
        await waitFor(() => expect(client.getQueryState(projectKeys.config())?.status).toBe('success'));
        await waitFor(() => expect(screen.getByText(i18n.t('home.services.projects.title'))).toBeTruthy());
        expect(screen.queryByText(i18n.t('home.services.latex.title'))).toBeNull();
        expect(screen.queryByRole('link', { name: i18n.t('projects.overleafAccess.open') })).toBeNull();
    });

    it('has no LaTeX card where the catalogue has no LaTeX resources', async () => {
        globalThis.__nodesApi = api({ resources: [CORES], eligible: [BUDGET] });
        const { client } = renderView(<Home />);
        await waitFor(() => expect(client.getQueryState(projectKeys.config())?.status).toBe('success'));
        expect(screen.getByText(i18n.t('home.services.projects.title'))).toBeTruthy();
        expect(screen.queryByText(i18n.t('home.services.latex.title'))).toBeNull();
    });
});

// The start page of the new layout (ui-v2): all projects and "Meine Ressourcen" for whoever has a project, the service cards for whoever has none.
describe('Home (ui-v2)', () => {
    const v2 = () => { globalThis.__cloudStatus = { isRoot: false, pending: 0, hasBudgets: false, canRequestBudgets: false, offered: [], uiV2: true, ready: true, refresh: () => {} }; };
    const withProjects = (items) => { globalThis.__nodesApi = { ...fakeNodesApi(), ...(items && { listMine: async () => ({ items, total: items.length }) }) }; };
    const renderAt = (path) => {
        const memory = memoryLocation({ path, record: true });
        return { memory, ...renderView(<Router hook={memory.hook}><Home /></Router>) };
    };
    const own = async () => (await fakeNodesApi().listMine()).items;

    it('with projects: all projects and Meine Ressourcen, no service cards', async () => {
        v2();
        withProjects(await own());
        renderAt('/');
        expect(await screen.findByText(i18n.t('projects.v2.heading_all'))).toBeTruthy();
        expect(await screen.findByText(i18n.t('projects.v2.offers.title'))).toBeTruthy();
        expect(screen.queryByText(i18n.t('home.hero.title'))).toBeNull();
        expect(document.getElementById('my-resources')).toBeTruthy();
    });

    it('without projects: the service cards and Meine Ressourcen', async () => {
        v2();
        withProjects([]);
        renderAt('/');
        expect(await screen.findByText(i18n.t('home.services.projects.title'))).toBeTruthy();
        expect(await screen.findByText(i18n.t('projects.v2.offers.title'))).toBeTruthy();
        expect(screen.queryByText(i18n.t('projects.v2.heading_all'))).toBeNull();
    });

    it('/?project=p_1 opens the side panel of the project', async () => {
        v2();
        withProjects(await own());
        renderAt('/?project=p_1');
        expect(await screen.findByRole('dialog')).toBeTruthy();
        expect(within(screen.getByRole('dialog')).getAllByText('Mein Projekt').length).toBeGreaterThan(0);
    });

    it('starting a workspace from a tile leads to /workspaces/servers/start?project=', async () => {
        v2();
        // A project of kind workspaces: its resource is one the catalogue puts in that area.
        const node = { ...(await own()).find(n => n.name === 'Mein Projekt'), limit: { 'ws-cpu': 2 }, pending: null, allocations: [] };
        withProjects([node]);
        const getConfig = globalThis.__nodesApi.getConfig;
        globalThis.__nodesApi.getConfig = async () => ({ ...(await getConfig()), resources: [{ id: 'ws-cpu', name: 'Workspace CPU', provider: 'aiaas', area: 'workspaces', default: 1, min: 1, max: 8 }] });
        globalThis.__gpuApi = { listProjects: async () => [{ slug: 'mein-projekt', tree_node: node.id, profiles: ['cpu'], limits: {} }] };
        const { memory } = renderAt('/');
        fireEvent.click(await screen.findByText(i18n.t('projects.v2.action.start')));
        expect(memory.history.at(-1)).toMatch(/^\/workspaces\/servers\/start\?project=mein-projekt$/);
    });

    it('before the gate is known: only the loader, no service cards', async () => {
        globalThis.__cloudStatus = { isRoot: false, pending: 0, hasBudgets: false, canRequestBudgets: false, offered: [], uiV2: false, ready: false, refresh: () => {} };
        withProjects(await own());
        renderAt('/');
        await new Promise(r => setTimeout(r, 50));
        expect(screen.queryByText(i18n.t('home.services.projects.title'))).toBeNull();
        expect(screen.queryByText(i18n.t('home.hero.title'))).toBeNull();
    });

    it('classic (uiV2 off): the service cards only, no project list', async () => {
        withProjects(await own());
        const { client } = renderAt('/');
        expect(await screen.findByText(i18n.t('home.services.projects.title'))).toBeTruthy();
        expect(client.getQueryData(projectKeys.mine())).toBeUndefined();
        expect(screen.queryByText(i18n.t('projects.v2.heading_all'))).toBeNull();
        expect(screen.queryByText(i18n.t('projects.v2.offers.title'))).toBeNull();
    });
});
