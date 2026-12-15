// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { fakeNodesApi, fixtureTree, renderView } from '/test/render-harness.jsx';
import i18n from '/i18n/index.js';

// The LLM page has one button to create a project: with projects it asks "just for me" (the personal LLM project, ready at once) or "for a group" (the dialog); without projects the notice stays and the button opens the dialog directly.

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
const CONFIG = { resources: [LLM], roles: ['member'], caps: [] };
const CREATED = { id: 'p_new', kind: 'project', name: 'LLM persönlich' };

async function setup({ state, withProjects = true }) {
    const api = fakeNodesApi(fixtureTree());
    const { items } = await api.listMine();
    const base = { ...items.find(n => n.name === 'Mein Projekt'), pending: null, allocations: [] };
    const pure = { ...base, id: 'p_llm', name: 'Nur Sprachmodelle', limit: { 'llm-tokens': 1000 } };
    api.listMine = async () => (withProjects ? { items: [pure], total: 1 } : { items: [], total: 0 });
    const budget = { id: 'b_ai', kind: 'budget', status: 'approved', name: 'KI', limit: { 'llm-tokens': 100000 }, usage: {}, auto_approve: { per_requester_limit: { 'llm-tokens': 1000 } } };
    api.listEligibleForMe = async () => ({ items: [budget], total: 1 });
    api.getLlmAutoProject = async () => state;
    api.createLlmAutoProject = vi.fn(async () => ({ status: 'created', project: CREATED }));
    api.resetLlmDeclined = vi.fn(async () => {});
    globalThis.__testApi = api;
    return api;
}

const newButton = () => screen.findByRole('button', { name: i18n.t('projects.kind.llmProject') });

afterEach(() => { cleanup(); delete globalThis.__testApi; });

describe('the LLM page with projects', () => {
    it('has no notice, and the button asks just for me or for a group; just for me creates the personal project', async () => {
        const api = await setup({ state: { declined: false, offer: true } });
        renderView(<MyProjectsView area="llm" />, { config: CONFIG });
        await screen.findByText('Nur Sprachmodelle');
        expect(screen.queryByText(i18n.t('projects.llmAutoProject.offerText'))).toBeNull();
        fireEvent.click(await newButton());
        expect(await screen.findByText(i18n.t('projects.llmAutoProject.choiceGroup'))).toBeTruthy();
        fireEvent.click(screen.getByText(i18n.t('projects.llmAutoProject.choiceMine')));
        expect(await screen.findByText(i18n.t('projects.llmAutoProject.created', { name: 'LLM persönlich' }))).toBeTruthy();
        expect(api.createLlmAutoProject).toHaveBeenCalledTimes(1);
    });

    it('for a group opens the dialog for a new LLM project', async () => {
        await setup({ state: { declined: false, offer: true } });
        renderView(<MyProjectsView area="llm" />, { config: CONFIG });
        await screen.findByText('Nur Sprachmodelle');
        fireEvent.click(await newButton());
        fireEvent.click(await screen.findByText(i18n.t('projects.llmAutoProject.choiceGroup')));
        expect(await screen.findByText(i18n.t('projects.kind.newTitle_llm'))).toBeTruthy();
    });

    it('once declined, just for me switches it on again first and then creates it', async () => {
        const api = await setup({ state: { declined: true, offer: true } });
        const calls = [];
        api.resetLlmDeclined = vi.fn(async () => { calls.push('reset'); });
        api.createLlmAutoProject = vi.fn(async () => { calls.push('create'); return { status: 'created', project: CREATED }; });
        renderView(<MyProjectsView area="llm" />, { config: CONFIG });
        await screen.findByText('Nur Sprachmodelle');
        fireEvent.click(await newButton());
        fireEvent.click(await screen.findByText(i18n.t('projects.llmAutoProject.choiceMineDeclined')));
        await screen.findByText(i18n.t('projects.llmAutoProject.created', { name: 'LLM persönlich' }));
        expect(calls).toEqual(['reset', 'create']);
    });

    it('is the plain button without an offer', async () => {
        await setup({ state: { declined: false, offer: false } });
        renderView(<MyProjectsView area="llm" />, { config: CONFIG });
        await screen.findByText('Nur Sprachmodelle');
        const button = await newButton();
        expect(button.getAttribute('data-variant')).toBe('filled');
        fireEvent.click(button);
        expect(await screen.findByText(i18n.t('projects.kind.newTitle_llm'))).toBeTruthy();
        expect(screen.queryByText(i18n.t('projects.llmAutoProject.choiceMine'))).toBeNull();
    });
});

describe('the LLM page without projects', () => {
    it('shows the notice, and the button opens the dialog directly', async () => {
        await setup({ state: { declined: false, offer: true }, withProjects: false });
        renderView(<MyProjectsView area="llm" />, { config: CONFIG });
        expect(await screen.findByText(i18n.t('projects.llmAutoProject.offerText'))).toBeTruthy();
        fireEvent.click(await newButton());
        expect(await screen.findByText(i18n.t('projects.kind.newTitle_llm'))).toBeTruthy();
        expect(screen.queryByText(i18n.t('projects.llmAutoProject.choiceMine'))).toBeNull();
    });
});

describe('the notice of the LLM page', () => {
    it('keeps what its create got back after the list has its first project', async () => {
        const api = await setup({ state: { declined: false, offer: true }, withProjects: false });
        let created = false;
        api.listMine = async () => (created ? { items: [{ id: 'p_new', kind: 'project', name: 'LLM persönlich', status: 'approved', owner: 'user:x', limit: { 'llm-tokens': 10 }, allocations: [], pending: null }], total: 1 } : { items: [], total: 0 });
        api.createLlmAutoProject = vi.fn(async () => { created = true; return { status: 'created', project: CREATED }; });
        renderView(<MyProjectsView area="llm" />, { config: CONFIG });
        fireEvent.click(await screen.findByRole('button', { name: i18n.t('projects.llmAutoProject.create') }));
        expect(await screen.findByText(i18n.t('projects.llmAutoProject.created', { name: 'LLM persönlich' }))).toBeTruthy();
        await waitFor(() => expect(screen.queryByText(i18n.t('projects.llmAutoProject.offerText'))).toBeNull());
        expect(screen.getByText(i18n.t('projects.llmAutoProject.created', { name: 'LLM persönlich' }))).toBeTruthy();
        expect(api.createLlmAutoProject).toHaveBeenCalledTimes(1);
    });
});

describe('the answer above the list', () => {
    it('can be closed', async () => {
        await setup({ state: { declined: false, offer: true } });
        renderView(<MyProjectsView area="llm" />, { config: CONFIG });
        await screen.findByText('Nur Sprachmodelle');
        fireEvent.click(await newButton());
        fireEvent.click(await screen.findByText(i18n.t('projects.llmAutoProject.choiceMine')));
        const created = await screen.findByText(i18n.t('projects.llmAutoProject.created', { name: 'LLM persönlich' }));
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.llmAutoProject.close') }));
        await waitFor(() => expect(created.isConnected).toBe(false));
    });
});

describe('the cloud page', () => {
    it('has no just for me', async () => {
        await setup({ state: { declined: false, offer: true } });
        renderView(<MyProjectsView area="cloud" />, { config: { resources: [LLM, { id: 'vcpu', name: 'vCPU', unit: 'vCPU', kind: 'quota', provider: 'openstack', area: 'cloud' }], roles: ['member'], caps: [] } });
        await waitFor(() => expect(screen.queryByText(i18n.t('projects.llmAutoProject.choiceMine'))).toBeNull());
    });
});
