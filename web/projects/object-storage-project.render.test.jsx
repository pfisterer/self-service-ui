// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { fakeNodesApi, renderView } from '/test/render-harness.jsx';
import i18n from '/i18n/index.js';

// A cloud project with object storage alone (17.12.2026): the cloud page's button asks "with virtual machines" or "object storage only" where object storage is offered (a resource marked object_storage, the gate storage open); the latter opens the dialog with only the object storage, filled, and the project asks for nothing else.

vi.mock('/projects/api-nodes.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useNodesApi: () => globalThis.__testApi };
});
vi.mock('/projects/cloud-status.jsx', () => ({
    useCloudStatus: () => ({ isRoot: false, pending: 0, hasBudgets: false, ready: true, refresh: () => {} }),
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

const { MyProjectsView } = await import('/projects/view-my-projects.jsx');
const { ProjectFormModal } = await import('/projects/modal-project-form.jsx');

const t = (k, o) => i18n.t(k, o);
const CORES = { id: 'cores', name: 'Cores', default: 4, min: 0, max: 64, provider: 'openstack' };
const OBJECT = { id: 'object-gb', name: 'Object storage', unit: 'GB', default: 0, min: 0, max: 10000, provider: 'openstack', object_storage: true };
const RESOURCES = [CORES, OBJECT];
const CONFIG = { resources: RESOURCES, roles: ['member'], caps: [], features: { storage: true }, objectStorage: { endpoint: 'https://s3.example', region: 'default', quotas: true } };
const GRUND = {
    id: 'b_grund', kind: 'budget', status: 'approved', name: 'Beschäftigte', parent_id: 'root', parent_path: [],
    limit: { cores: 100, 'object-gb': 500 }, usage: {}, eligible_requesters: ['group:staff'],
    auto_approve: { per_requester_limit: { cores: 8, 'object-gb': 5 } },
};

let api;
beforeEach(() => {
    api = fakeNodesApi();
    api.getConfig = async () => CONFIG;
    api.listMine = async () => ({ items: [], total: 0 });
    api.listMyBudgets = async () => ({ items: [], total: 0 });
    api.listEligibleForMe = async () => ({ items: [GRUND], total: 1 });
    globalThis.__testApi = api;
});
afterEach(() => { cleanup(); delete globalThis.__testApi; });

const newButton = () => screen.findByRole('button', { name: t('projects.kind.cloudProject') });

describe('the cloud page with object storage', () => {
    it('asks with virtual machines or object storage only', async () => {
        renderView(<MyProjectsView area="cloud" />, { config: CONFIG });
        fireEvent.click(await newButton());
        expect(await screen.findByText(t('projects.kind.cloudChoiceVms'))).toBeTruthy();
        fireEvent.click(screen.getByText(t('projects.kind.cloudChoiceObjectStorage')));
        expect(await screen.findByText(t('projects.kind.newTitle_objectStorage'))).toBeTruthy();
    });

    it('with virtual machines opens the cloud dialog as before', async () => {
        renderView(<MyProjectsView area="cloud" />, { config: CONFIG });
        fireEvent.click(await newButton());
        fireEvent.click(await screen.findByText(t('projects.kind.cloudChoiceVms')));
        expect(await screen.findByText(t('projects.kind.newTitle_cloud'))).toBeTruthy();
    });

    it('is the plain button where the gate storage is closed', async () => {
        const closed = { ...CONFIG, features: { storage: false } };
        api.getConfig = async () => closed;
        renderView(<MyProjectsView area="cloud" />, { config: closed });
        fireEvent.click(await newButton());
        expect(await screen.findByText(t('projects.kind.newTitle_cloud'))).toBeTruthy();
        expect(screen.queryByText(t('projects.kind.cloudChoiceObjectStorage'))).toBeNull();
    });
});

describe('the dialog with object storage alone', () => {
    const open = () => renderView(<ProjectFormModal opened onClose={() => {}} resources={RESOURCES} roles={['member']}
        eligibleBudgets={[GRUND]} myBudgets={[]} initialKind="cloud" objectStorageOnly />, { config: CONFIG });
    const fill = () => {
        fireEvent.change(screen.getByLabelText(new RegExp(t('projects.projectForm.name'))), { target: { value: 'Messdaten' } });
        fireEvent.change(screen.getByLabelText(new RegExp(t('projects.projectForm.purpose'))), { target: { value: 'Ablage der Messdaten des Labors' } });
    };

    it('asks for the object storage only, filled with what the budget grants at once, and sends nothing else', async () => {
        const created = [];
        api.createNode = vi.fn(async (body) => { created.push(body); return { id: 'p_new', kind: 'project', ...body }; });
        open();
        await screen.findByText(t('projects.kind.newTitle_objectStorage'));
        fill();
        fireEvent.click(screen.getByRole('tab', { name: /Resources|Ressourcen/ }));
        expect((await screen.findByLabelText(/Object storage/)).value).toBe('5');
        expect(screen.queryByLabelText(/Cores/)).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: t('projects.projectForm.submitNew') }));
        await waitFor(() => expect(created.length).toBe(1));
        expect(created[0].limit).toEqual({ 'object-gb': 5 });
    });

    it('starts at 10 GB where the budget grants none at once', async () => {
        const created = [];
        api.createNode = vi.fn(async (body) => { created.push(body); return { id: 'p_new', kind: 'project', ...body }; });
        const none = { ...GRUND, auto_approve: { per_requester_limit: { cores: 8 } } };
        renderView(<ProjectFormModal opened onClose={() => {}} resources={RESOURCES} roles={['member']}
            eligibleBudgets={[none]} myBudgets={[]} initialKind="cloud" objectStorageOnly />, { config: CONFIG });
        await screen.findByText(t('projects.kind.newTitle_objectStorage'));
        fill();
        fireEvent.click(screen.getByRole('button', { name: t('projects.forms.submitRequest') }));
        await waitFor(() => expect(created.length).toBe(1));
        expect(created[0].limit).toEqual({ 'object-gb': 10 });
    });
});
