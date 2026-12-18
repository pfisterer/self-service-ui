// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import i18n from '/i18n/index.js';
import { renderView } from '/test/render-harness.jsx';
import { StorageView } from './view-storage.jsx';

const ME = 'dennis.pfisterer@dhbw.de';
const OWN = { id: 'p1', kind: 'project', status: 'approved', name: 'Mein Projekt', limit: { cores: 2 }, viewer_relation: 'owner', owner: `user:${ME}` };
const OS = { endpoint: 'https://s3.dhbw.cloud:6780', region: 'DHBW-MA' };

const CONFIG = { resources: [{ id: 'cores', name: 'Cores', area: 'cloud' }], roles: [], objectStorage: { ...OS, quotas: true } };

let api;
let acting = null;
vi.mock('/providers/act-as.jsx', () => ({ useActAs: () => ({ actingAs: acting }) }));
vi.mock('./api-storage.js', () => ({ useStorageApi: () => globalThis.__storageApi }));
vi.mock('/projects/api-nodes.jsx', async (importOriginal) => ({
    ...(await importOriginal()),
    useNodesApi: () => ({ getActAs: async () => globalThis.__actAs, listMine: async () => ({ items: globalThis.__mine, total: globalThis.__mine.length }) }),
}));

function setup({ mine = [OWN], keys = [], info = {}, config = CONFIG, actAs = null } = {}) {
    globalThis.__mine = mine;
    globalThis.__actAs = actAs;
    api = {
        listKeys: vi.fn(async () => keys),
        createKey: vi.fn(async () => ({ access: 'AKNEW', secret: 'SECRETNEW', created_at: '2026-12-16T09:40:00Z' })),
        deleteKey: vi.fn(async () => {}),
        getInfo: vi.fn(async () => ({ ...OS, limit_gb: 10, used_gb: 2.5, measured: true, buckets: [{ name: 'data', bytes: 1610612736, objects: 7 }], ...info })),
    };
    globalThis.__storageApi = api;
    return renderView(<StorageView />, { config });
}

describe('StorageView', () => {
    beforeEach(async () => { vi.clearAllMocks(); acting = null; await i18n.changeLanguage('de'); });
    afterEach(cleanup);

    it('points to the projects when none is suitable', async () => {
        setup({ mine: [{ ...OWN, status: 'pending' }] });
        const link = await screen.findByRole('link', { name: /Projekte/ });
        expect(link.getAttribute('href')).toBe('/cloud/projects');
    });

    it('creates a key, shows secret and snippets once, and drops the secret on close', async () => {
        setup();
        fireEvent.click(await screen.findByRole('button', { name: 'Schlüssel anlegen' }));
        await waitFor(() => expect(api.createKey).toHaveBeenCalledWith('p1'));
        expect(await screen.findAllByText(/SECRETNEW/)).not.toHaveLength(0);
        await waitFor(() => {
            expect(document.body.textContent).toContain('aws configure set endpoint_url https://s3.dhbw.cloud:6780 --profile dhbw-mein-projekt');
            expect(document.body.textContent).toContain("'addressing_style': 'path'");
            expect(document.body.textContent).toContain('force_path_style = true');
            expect(document.body.textContent).toContain('AKNEW');
        });
        fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));
        await waitFor(() => expect(document.body.textContent).not.toContain('SECRETNEW'));
    });

    it('offers a project in which the viewer is a member through a group', async () => {
        const viaGroup = { ...OWN, id: 'p2', name: 'Gruppenprojekt', viewer_relation: 'member', owner: 'user:other@dhbw.de', authorized_users: [{ token: 'group:kurs-a', role: 'member' }] };
        setup({ mine: [viaGroup], actAs: { effective_tokens: [`user:${ME}`, 'group:kurs-a'] } });
        expect(await screen.findByRole('button', { name: 'Schlüssel anlegen' })).toBeTruthy();
    });

    it('hides key creation while acting for someone but keeps deleting', async () => {
        acting = 'other@dhbw.de';
        setup({ keys: [{ access: 'AKOLD', created_at: null }] });
        expect(await screen.findByText('Schlüssel legt die Person selbst in ihrer eigenen Anmeldung an.')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Schlüssel anlegen' })).toBeNull();
        expect(await screen.findByRole('button', { name: 'Löschen' })).toBeTruthy();
    });

    it('says so when the server has no object storage', async () => {
        setup({ config: { ...CONFIG, objectStorage: undefined } });
        expect(await screen.findByText('Der Objektspeicher ist zurzeit nicht verfügbar.')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Schlüssel anlegen' })).toBeNull();
    });

    it('says so when the feature gate storage is closed to the viewer', async () => {
        setup({ config: { ...CONFIG, features: { storage: false } } });
        expect(await screen.findByText('Der Objektspeicher ist zurzeit nicht verfügbar.')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Schlüssel anlegen' })).toBeNull();
    });

    it('deletes a key after confirmation', async () => {
        setup({ keys: [{ access: 'AKOLD', created_at: '2026-12-01T10:00:00Z' }] });
        fireEvent.click(await screen.findByRole('button', { name: 'Löschen' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Schlüssel löschen' }));
        await waitFor(() => expect(api.deleteKey).toHaveBeenCalledWith('p1', 'AKOLD'));
    });

    it('shows usage and buckets only once measured', async () => {
        setup();
        expect(await screen.findByText(/ca\. 2,5 von 10 GB/)).toBeTruthy();
        expect(screen.getByText('data')).toBeTruthy();
        cleanup();
        setup({ info: { measured: false, used_gb: null, buckets: [] } });
        await screen.findByRole('button', { name: 'Schlüssel anlegen' });
        await waitFor(() => expect(api.getInfo).toHaveBeenCalled());
        expect(screen.queryByText(/ca\. /)).toBeNull();
    });
});
