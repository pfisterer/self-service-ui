// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import i18n from '/i18n/index.js';
import { renderView } from '/test/render-harness.jsx';
import { projectKeys } from '/projects/query-keys.js';

// The LaTeX card of the start page: no way to LaTeX projects any more, but whether the budgets give access to Overleaf, and the button that opens it; whoever has no access gets no card.

vi.mock('/features.js', async (importOriginal) => ({ ...(await importOriginal()), cloudProjectsEnabled: true, overleafUrl: 'https://overleaf.example.org' }));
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

afterEach(() => { cleanup(); delete globalThis.__nodesApi; });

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
