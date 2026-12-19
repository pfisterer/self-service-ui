// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import i18n from '/i18n/index.js';
import { renderView } from '/test/render-harness.jsx';
import { OpenstackCredentials } from './openstack-credentials.jsx';

const ME = 'dennis.pfisterer@dhbw.de';
const P1 = { id: 'p1', kind: 'project', status: 'approved', name: 'Mein Projekt', limit: { cores: 2 }, viewer_relation: 'owner', owner: `user:${ME}` };
const P2 = { id: 'p2', kind: 'project', status: 'approved', name: 'Lesezugriff', limit: { cores: 2 }, viewer_relation: 'member', owner: 'user:other@dhbw.de', authorized_users: [{ token: `user:${ME}`, role: 'reader' }] };
const P3 = { id: 'p3', kind: 'project', status: 'pending', name: 'Wartend', limit: { cores: 2 }, viewer_relation: 'owner', owner: `user:${ME}` };
const CONFIG = { resources: [{ id: 'cores', name: 'Cores', area: 'cloud' }], roles: [], openstackCredentials: { maxTtlHours: 0, authUrl: 'https://keystone.example/v3', region: 'DHBW-MA' } };
const YAML = 'clouds:\n  mein-projekt:\n    auth_type: v3applicationcredential\n    auth:\n      application_credential_secret: GEHEIM123\n';

let api;
vi.mock('./api-openstack-credentials.js', async (importOriginal) => ({
    ...(await importOriginal()),
    useOpenstackCredentialsApi: () => globalThis.__osApi,
}));
vi.mock('/projects/api-nodes.jsx', async (importOriginal) => ({
    ...(await importOriginal()),
    useNodesApi: () => ({ getActAs: async () => null, listMine: async () => ({ items: globalThis.__mine, total: globalThis.__mine.length }) }),
}));

function setup({ mine = [P1, P2, P3], list = [], config = CONFIG } = {}) {
    globalThis.__mine = mine;
    api = {
        list: vi.fn(async () => list),
        create: vi.fn(async (body) => ({ credentials: body.node_ids.map(id => ({ id: `c-${id}`, name: body.name, node_id: id })), clouds_yaml: YAML })),
        remove: vi.fn(async () => {}),
    };
    globalThis.__osApi = api;
    return renderView(<OpenstackCredentials />, { config });
}

describe('OpenstackCredentials', () => {
    beforeEach(async () => { vi.clearAllMocks(); window.history.replaceState(null, '', '/cloud/tokens'); await i18n.changeLanguage('de'); });
    afterEach(cleanup);

    it('shows nothing without config.openstackCredentials', async () => {
        setup({ config: { ...CONFIG, openstackCredentials: undefined } });
        await new Promise(r => setTimeout(r, 30));
        expect(screen.queryByText('OpenStack-Zugangsdaten')).toBeNull();
        expect(api.list).not.toHaveBeenCalled();
    });

    it('offers only active cloud projects with owner, member or reader role, and preselects ?project=', async () => {
        window.history.replaceState(null, '', '/cloud/tokens?project=p2');
        setup();
        const own = await screen.findByRole('checkbox', { name: 'Mein Projekt' });
        const reader = await screen.findByRole('checkbox', { name: 'Lesezugriff' });
        expect(screen.queryByRole('checkbox', { name: 'Wartend' })).toBeNull();
        expect(own.checked).toBe(false);
        expect(reader.checked).toBe(true);
    });

    it('sends null, 24, 720 or 2160 hours for the chosen lifetime', async () => {
        setup();
        fireEvent.click(await screen.findByRole('checkbox', { name: 'Mein Projekt' }));
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'tofu' } });
        const pick = async (label) => { fireEvent.click(screen.getAllByLabelText('Laufzeit')[0]); fireEvent.click(await screen.findByRole('option', { name: label, hidden: true })); };
        for (const [label, hours] of [['unbefristet', null], ['1 Tag', 24], ['30 Tage', 720], ['90 Tage', 2160]]) {
            await pick(label);
            fireEvent.click(screen.getByRole('button', { name: 'Zugangsdaten anlegen' }));
            await waitFor(() => expect(api.create).toHaveBeenLastCalledWith({ node_ids: ['p1'], name: 'tofu', expires_in_hours: hours }));
            fireEvent.click(await screen.findByRole('button', { name: 'Schließen' }));
            await waitFor(() => expect(screen.queryByRole('button', { name: 'Schließen' })).toBeNull());
            fireEvent.click(screen.getByRole('checkbox', { name: 'Mein Projekt' }));
            fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'tofu' } });
        }
    });

    it('hides unlimited and disables longer lifetimes when a maximum is set', async () => {
        setup({ config: { ...CONFIG, openstackCredentials: { ...CONFIG.openstackCredentials, maxTtlHours: 720 } } });
        fireEvent.click((await screen.findAllByLabelText('Laufzeit'))[0]);
        expect(await screen.findByRole('option', { name: '30 Tage', hidden: true })).toBeTruthy();
        expect(screen.queryByRole('option', { name: 'unbefristet', hidden: true })).toBeNull();
        expect(screen.getByRole('option', { name: '90 Tage', hidden: true }).getAttribute('data-combobox-disabled')).toBe('true');
        expect(screen.getByRole('option', { name: '1 Tag', hidden: true }).getAttribute('data-combobox-disabled')).toBeNull();
    });

    it('shows clouds.yaml once with download and copy, and drops it on close', async () => {
        const writeText = vi.fn(async () => {});
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
        let blob;
        URL.createObjectURL = vi.fn((b) => { blob = b; return 'blob:x'; });
        URL.revokeObjectURL = vi.fn();
        const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { this.__download = this.download; });
        setup();
        fireEvent.click(await screen.findByRole('checkbox', { name: 'Mein Projekt' }));
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'tofu' } });
        fireEvent.click(screen.getByRole('button', { name: 'Zugangsdaten anlegen' }));
        expect(await screen.findByText('Die Datei enthält Zugangsdaten. Nicht in Git einchecken oder weitergeben.')).toBeTruthy();
        expect(document.body.textContent).toContain('GEHEIM123');
        fireEvent.click(screen.getByRole('button', { name: 'Kopieren' }));
        await waitFor(() => expect(writeText).toHaveBeenCalledWith(YAML));
        fireEvent.click(screen.getByRole('button', { name: 'Herunterladen' }));
        expect(blob.type).toContain('text/yaml');
        expect(click.mock.instances[0].__download).toBe('clouds.yaml');
        fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));
        await waitFor(() => expect(document.body.textContent).not.toContain('GEHEIM123'));
    });

    it('lists credentials with project and expiry and deletes after confirmation', async () => {
        setup({ list: [
            { id: 'c1', name: 'tofu', node_id: 'p1', project_name: 'Mein Projekt', expires_at: null, roles: ['member'] },
            { id: 'c2', name: 'ci', node_id: 'p2', project_name: 'Lesezugriff', expires_at: '2027-01-01T10:00:00Z', roles: ['reader'] },
        ] });
        expect((await screen.findAllByRole('cell', { name: 'unbefristet' })).length).toBe(1);
        fireEvent.click((await screen.findAllByRole('button', { name: 'Löschen' }))[0]);
        fireEvent.click(await screen.findByRole('button', { name: 'Zugangsdaten löschen' }));
        await waitFor(() => expect(api.remove).toHaveBeenCalledWith('c1'));
    });

    it('keeps the clouds.yaml dialog open on an outside click and reports a failed copy', async () => {
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => { throw new Error('denied'); }) }, configurable: true });
        setup();
        fireEvent.click(await screen.findByRole('checkbox', { name: 'Mein Projekt' }));
        fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'tofu' } });
        fireEvent.click(screen.getByRole('button', { name: 'Zugangsdaten anlegen' }));
        await screen.findByText('Die Datei enthält Zugangsdaten. Nicht in Git einchecken oder weitergeben.');
        fireEvent.mouseDown(document.querySelector('.mantine-Modal-overlay'));
        fireEvent.click(document.querySelector('.mantine-Modal-overlay'));
        await new Promise(r => setTimeout(r, 50));
        expect(document.body.textContent).toContain('GEHEIM123');
        fireEvent.click(screen.getByRole('button', { name: 'Kopieren' }));
        expect(await screen.findByText(/nicht in die Zwischenablage kopiert/)).toBeTruthy();
    });
});
