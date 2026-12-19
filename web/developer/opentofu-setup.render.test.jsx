// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import i18n from '/i18n/index.js';
import { renderView } from '/test/render-harness.jsx';
import { OpenTofuSetup } from './opentofu-setup.jsx';

const ME = 'dennis.pfisterer@dhbw.de';
const P1 = { id: 'p1', kind: 'project', status: 'approved', name: 'Mein Projekt', limit: { cores: 2 }, viewer_relation: 'owner', owner: `user:${ME}` };
const CONFIG = { resources: [{ id: 'cores', name: 'Cores', area: 'cloud' }], roles: [] };

let nodes;
let zones;
vi.mock('/projects/api-nodes.jsx', async (importOriginal) => ({
    ...(await importOriginal()),
    useNodesApi: () => globalThis.__nodes,
}));
vi.mock('/dyndns/api-zones.jsx', async (importOriginal) => ({
    ...(await importOriginal()),
    useZonesApi: () => globalThis.__zones,
}));

function setup({ zonesCreate } = {}) {
    nodes = {
        getActAs: async () => null,
        listMine: async () => ({ items: [P1], total: 1 }),
        createApiToken: vi.fn(async () => ({ id: 11, token_string: 'os_mgt_GEHEIM1' })),
        deleteApiToken: vi.fn(async () => {}),
    };
    zones = { createToken: vi.fn(zonesCreate ?? (async () => ({ id: 22, token_string: 'dynz_token_GEHEIM2' }))) };
    globalThis.__nodes = nodes;
    globalThis.__zones = zones;
    window.appconfig = { cloudResourcesMcpUrl: 'https://os-mgt-api.staging.dhbw.cloud/mcp', dynamicZonesBaseUrl: 'https://ui.staging.dhbw.cloud/api/dyndns/' };
    renderView(<OpenTofuSetup />, { config: CONFIG });
}

const open = async () => fireEvent.click(await screen.findByRole('button', { name: 'Für OpenTofu einrichten' }));

describe('OpenTofuSetup', () => {
    beforeEach(async () => { vi.clearAllMocks(); await i18n.changeLanguage('de'); });
    afterEach(cleanup);

    it('creates both tokens with the same lifetime and a dated description, not read-only', async () => {
        setup();
        await open();
        fireEvent.click(await screen.findByRole('button', { name: 'Tokens anlegen' }));
        await waitFor(() => expect(zones.createToken).toHaveBeenCalled());
        const want = { readOnly: false, description: expect.stringMatching(/^OpenTofu \(\d{2}\.\d{2}\.\d{4}\)$/), ttlHours: 8760 };
        expect(nodes.createApiToken).toHaveBeenCalledWith(want);
        expect(zones.createToken).toHaveBeenCalledWith(want);
    });

    it('shows credentials.json with the public URLs and the example main.tf, with the warning', async () => {
        setup();
        await open();
        fireEvent.click(await screen.findByRole('button', { name: 'Tokens anlegen' }));
        expect(await screen.findByText('Die Datei enthält Zugangsdaten. Nicht in Git einchecken oder weitergeben.')).toBeTruthy();
        const text = document.body.textContent;
        expect(text).toContain('~/.config/dhbw-cloud/credentials.json');
        expect(text).toContain('"url": "https://os-mgt-api.staging.dhbw.cloud"');
        expect(text).toContain('"token": "os_mgt_GEHEIM1"');
        expect(text).toContain('"token": "dynz_token_GEHEIM2"');
        expect(text).toContain('"url": "https://dyndnsapi.dhbw.cloud"');
        expect(text).toContain('source = "pfisterer/dhbwcloud"');
        expect(text).toContain('Mein Projekt = p1');
    });

    it('downloads both files by name and copies credentials.json', async () => {
        const writeText = vi.fn(async () => {});
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
        URL.createObjectURL = vi.fn(() => 'blob:x');
        URL.revokeObjectURL = vi.fn();
        const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { this.__download = this.download; });
        setup();
        await open();
        fireEvent.click(await screen.findByRole('button', { name: 'Tokens anlegen' }));
        await screen.findByText(/Nicht in Git einchecken/);
        fireEvent.click(screen.getByRole('button', { name: 'credentials.json herunterladen' }));
        fireEvent.click(screen.getByRole('button', { name: 'main.tf herunterladen' }));
        expect(click.mock.instances.map(i => i.__download)).toEqual(['credentials.json', 'main.tf']);
        fireEvent.click(screen.getByRole('button', { name: 'credentials.json kopieren' }));
        await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('os_mgt_GEHEIM1')));
    });

    it('deletes the first token and says so when the second cannot be created', async () => {
        setup({ zonesCreate: async () => { throw new Error('dns kaputt'); } });
        await open();
        fireEvent.click(await screen.findByRole('button', { name: 'Tokens anlegen' }));
        await waitFor(() => expect(nodes.deleteApiToken).toHaveBeenCalledWith(11));
        expect(await screen.findByText(/Es wurde nichts angelegt/)).toBeTruthy();
        expect(document.body.textContent).not.toContain('GEHEIM1');
    });

    it('keeps the dialog open on an outside click and drops the secrets on close', async () => {
        setup();
        await open();
        fireEvent.click(await screen.findByRole('button', { name: 'Tokens anlegen' }));
        await screen.findByText(/Nicht in Git einchecken/);
        fireEvent.mouseDown(document.querySelector('.mantine-Modal-overlay'));
        fireEvent.click(document.querySelector('.mantine-Modal-overlay'));
        await new Promise(r => setTimeout(r, 50));
        expect(document.body.textContent).toContain('GEHEIM1');
        fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));
        await waitFor(() => expect(document.body.textContent).not.toContain('GEHEIM1'));
    });
});
