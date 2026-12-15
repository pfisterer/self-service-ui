// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import i18n from '/i18n/index.js';
import { fakeNodesApi, renderView } from '/test/render-harness.jsx';

vi.mock('/projects/api-nodes.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useNodesApi: () => globalThis.__testApi };
});

vi.mock('/features.js', async (importOriginal) => ({ ...(await importOriginal()), llmEnabled: true }));

const { AreaOffersView } = await import('/projects/view-area-offers.jsx');

const CONFIG = {
    resources: [
        { id: 'cores', name: 'Cores', provider: 'openstack', area: 'cloud', default: 4, min: 0, max: 64 },
        { id: 'llm-mtokens', name: 'LLM tokens', unit: 'M tokens', provider: 'aiaas', area: 'llm', kind: 'window', window: '30d', default: 0, min: 0, max: 1000 },
        { id: 'ws-vcpu-hours', name: 'Workspace CPU', unit: 'vCPU h', provider: 'aiaas', area: 'workspaces', kind: 'window', window: '30d', default: 0, min: 0, max: 100000 },
    ],
    roles: ['member'],
};

const budget = {
    id: 'b_all', kind: 'budget', status: 'approved', name: 'Alle Bereiche', parent_id: 'root',
    limit: { 'llm-mtokens': 10000, 'ws-vcpu-hours': 50000, cores: 100 },
    available_resources: ['cores', 'llm-mtokens', 'ws-vcpu-hours'],
    auto_approve: { per_requester_limit: { 'llm-mtokens': 10, 'ws-vcpu-hours': 200, cores: 4 } },
    usage: {},
};

afterEach(cleanup);

// The tab "Ressourcen" of a service shows the card of that service alone, not the cards of all areas as the start page does.
describe('AreaOffersView', () => {
    it('shows exactly the card of its area and opens the new-project dialog for it', async () => {
        const api = fakeNodesApi();
        api.listEligibleForMe = async () => ({ items: [budget], total: 1 });
        globalThis.__testApi = api;

        const { container } = renderView(<AreaOffersView area="llm" />, { config: CONFIG });
        await waitFor(() => expect(container.querySelector('[data-area="llm"]')).toBeTruthy());
        expect(container.querySelectorAll('[data-area]').length).toBe(1);
        expect(container.querySelector('[data-area="cloud"]')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.v2.offers.create') }));
        const dialog = await screen.findByRole('dialog');
        // The dialog is for the LLM kind: it offers the LLM tokens and none of the cloud quantities.
        await waitFor(() => expect(dialog.textContent).toMatch(/LLM tokens/));
        expect(dialog.textContent).not.toMatch(/Cores/);
    });

    it('says so when the catalogue has no such area', async () => {
        const api = fakeNodesApi();
        globalThis.__testApi = api;
        const config = { ...CONFIG, resources: CONFIG.resources.filter(r => r.area !== 'llm') };
        const { container } = renderView(<AreaOffersView area="llm" />, { config });
        expect(await screen.findByText(i18n.t('projects.v2.offers.noneForArea'))).toBeTruthy();
        expect(container.querySelector('[data-area]')).toBeNull();
    });
});
