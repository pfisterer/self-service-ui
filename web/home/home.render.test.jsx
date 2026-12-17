// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import i18n from '/i18n/index.js';
import { fakeNodesApi, renderView } from '/test/render-harness.jsx';

// The start page: a welcome with the link to the documentation on dhbw.cloud, and one compact card per service of the menu; a link with ?project= still opens the list of all projects.

vi.mock('/features.js', async (importOriginal) => ({ ...(await importOriginal()), cloudProjectsEnabled: true, llmEnabled: true, overleafUrl: 'https://overleaf.example.org' }));
vi.mock('/nav.jsx', () => ({ useNav: () => ({ sections: globalThis.__sections ?? [], activeSection: null, activeItem: null, subNavItems: [] }) }));
vi.mock('/projects/cloud-status.jsx', () => ({
    useCloudStatus: () => ({ isRoot: false, pending: 0, hasBudgets: false, canRequestBudgets: false, offered: [], ready: true, refresh: () => {} }),
    CloudStatusProvider: ({ children }) => children,
}));
vi.mock('/projects/token-labels.jsx', () => ({
    useTokenLabels: () => ({ labelFor: (t) => t, loading: false }),
    tokenDisplay: (t) => t,
    tokenEmail: (t) => String(t).replace(/^user:/, ''),
    TokenLabelProvider: ({ children }) => children,
}));
vi.mock('/gpu/api-gpu.jsx', async (importOriginal) => ({ ...(await importOriginal()), useGpuApi: () => ({ listProjects: async () => [] }) }));
vi.mock('/projects/api-nodes.jsx', async (importOriginal) => ({ ...(await importOriginal()), useNodesApi: () => globalThis.__nodesApi }));

const { Home, DOCS_URL } = await import('/home/home.jsx');

const section = (id, hrefs) => ({ id, label: id, base: `/${id}`, href: hrefs[0], items: hrefs.map(href => ({ label: href, href })) });
const CLOUD = section('cloud', ['/cloud/projects', '/cloud/resources']);
const WS_MEMBER = section('workspaces', ['/workspaces/projects', '/workspaces/resources', '/workspaces/servers', '/workspaces/jobs']);
const WS_OFFER = section('workspaces', ['/workspaces/projects', '/workspaces/resources']);
const LATEX = section('latex', ['/latex/access']);
const DNS = section('dyndns', ['/dyndns/zones', '/dyndns/tls']);
const ADMIN = section('admin', ['/admin/budgets']);

const renderAt = (path) => {
    const memory = memoryLocation({ path, record: true });
    return { memory, ...renderView(<Router hook={memory.hook}><Home /></Router>) };
};
const card = (id) => screen.getByText(i18n.t(`home.services.${id}.title`)).closest('.mantine-Paper-root');

afterEach(() => { cleanup(); delete globalThis.__sections; delete globalThis.__nodesApi; });

describe('Home', () => {
    it('welcomes and links to the documentation on dhbw.cloud', () => {
        globalThis.__sections = [CLOUD];
        renderAt('/');
        expect(screen.getByText(i18n.t('home.hero.title'))).toBeTruthy();
        const docs = screen.getByRole('link', { name: i18n.t('home.docs') });
        expect(docs.getAttribute('href')).toBe(DOCS_URL);
        expect(docs.getAttribute('target')).toBe('_blank');
    });

    it('has a card for every service of the menu, none for Verwaltung, each with its guide', () => {
        globalThis.__sections = [CLOUD, WS_OFFER, DNS, ADMIN];
        renderAt('/');
        for (const id of ['cloud', 'workspaces', 'dyndns']) expect(card(id)).toBeTruthy();
        expect(screen.queryByText('admin')).toBeNull();
        const guide = within(card('dyndns')).getByRole('link', { name: i18n.t('home.guide') });
        expect(guide.getAttribute('href')).toBe(`${DOCS_URL}/dienste/dns-zertifikate`);
        expect(within(card('cloud')).getByRole('link', { name: i18n.t('home.services.cloud.open') }).getAttribute('href')).toBe('/cloud/projects');
    });

    it('leads a member to the tools of a service, an offer to its projects', () => {
        globalThis.__sections = [WS_MEMBER];
        renderAt('/');
        expect(screen.getByRole('link', { name: i18n.t('home.services.workspaces.open') }).getAttribute('href')).toBe('/workspaces/servers');
        cleanup();
        globalThis.__sections = [WS_OFFER];
        renderAt('/');
        expect(screen.getByRole('link', { name: i18n.t('home.services.workspaces.open') }).getAttribute('href')).toBe('/workspaces/projects');
    });

    it('opens Overleaf in a new tab from the LaTeX card', () => {
        globalThis.__sections = [LATEX];
        renderAt('/');
        const open = within(card('latex')).getByRole('link', { name: i18n.t('home.services.latex.open') });
        expect(open.getAttribute('href')).toBe('https://overleaf.example.org');
        expect(open.getAttribute('target')).toBe('_blank');
    });

    it('says so when no service is enabled', () => {
        globalThis.__sections = [ADMIN];
        renderAt('/');
        expect(screen.getByText(i18n.t('home.none'))).toBeTruthy();
    });

    it('/?project=p_1 opens the side panel of the project in the list of all projects', async () => {
        globalThis.__nodesApi = fakeNodesApi();
        renderAt('/?project=p_1');
        expect(await screen.findByRole('dialog')).toBeTruthy();
        expect(within(screen.getByRole('dialog')).getAllByText('Mein Projekt').length).toBeGreaterThan(0);
        expect(screen.queryByText(i18n.t('home.hero.title'))).toBeNull();
    });
});
