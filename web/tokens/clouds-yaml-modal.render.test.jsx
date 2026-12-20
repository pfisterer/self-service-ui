// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18n from '/i18n/index.js';
import { renderView } from '/test/render-harness.jsx';
import { CloudsYamlModal } from './clouds-yaml-modal.jsx';

// The clouds.yaml of one project, made in a dialog over its tile: name and lifetime, then the file in the same dialog; the credentials of this project below, the token page linked for all of them.

const P1 = { id: 'p1', kind: 'project', status: 'approved', name: 'Mein Projekt' };
const CONFIG = { resources: [], roles: [], openstackCredentials: { maxTtlHours: 0, authUrl: 'https://keystone.example/v3', region: 'DHBW-MA' } };
const YAML = 'clouds:\n  mein-projekt:\n    auth_type: v3applicationcredential\n';
const LIST = [
    { id: 'c1', name: 'laptop', node_id: 'p1', project_name: 'Mein Projekt', expires_at: null },
    { id: 'c2', name: 'anderes', node_id: 'p2', project_name: 'Anderes Projekt', expires_at: null },
];

vi.mock('./api-openstack-credentials.js', async (importOriginal) => ({
    ...(await importOriginal()),
    useOpenstackCredentialsApi: () => globalThis.__osApi,
}));

let api;
function setup() {
    api = {
        list: vi.fn(async () => LIST),
        create: vi.fn(async (body) => ({ credentials: [{ id: 'c3', name: body.name, node_id: 'p1' }], clouds_yaml: YAML })),
        remove: vi.fn(async () => {}),
    };
    globalThis.__osApi = api;
    return renderView(<CloudsYamlModal project={P1} onClose={() => {}} />, { config: CONFIG });
}

describe('CloudsYamlModal', () => {
    beforeEach(async () => { await i18n.changeLanguage('de'); });
    afterEach(cleanup);

    it('makes the clouds.yaml of this project and shows it in the same dialog', async () => {
        setup();
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText(i18n.t('projects.osCredentials.dialogTitle', { name: 'Mein Projekt' }))).toBeTruthy();
        fireEvent.change(within(dialog).getByRole('textbox', { name: /Name/ }), { target: { value: 'tofu' } });
        fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('projects.osCredentials.createFile') }));
        await waitFor(() => expect(api.create).toHaveBeenCalledWith({ node_ids: ['p1'], name: 'tofu', expires_in_hours: 720 }));
        expect(await screen.findByText(i18n.t('projects.osCredentials.newTitle'))).toBeTruthy();
        expect(screen.getByText(/v3applicationcredential/)).toBeTruthy();
    });

    it('lists only the credentials of this project and links to all of them', async () => {
        setup();
        expect(await screen.findByText('laptop')).toBeTruthy();
        expect(screen.queryByText('anderes')).toBeNull();
        expect(screen.getByRole('link', { name: i18n.t('projects.osCredentials.all') }).getAttribute('href')).toContain('/cloud/tokens');
    });

    it('creates nothing without a name', async () => {
        setup();
        const button = await screen.findByRole('button', { name: i18n.t('projects.osCredentials.createFile') });
        expect(button.disabled).toBe(true);
    });
});
