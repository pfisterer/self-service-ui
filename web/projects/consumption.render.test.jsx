// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import i18n from '/i18n/index.js';
import { fixtureTree, renderView } from '/test/render-harness.jsx';

// What the UI shows of consumption resources (LLM tokens), the hook "always the maximum" and the personal LLM project the service creates by itself.

vi.mock('/projects/api-nodes.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useNodesApi: () => globalThis.__testApi };
});
vi.mock('/projects/token-labels.jsx', () => ({
    useTokenLabels: () => ({}),
    tokenDisplay: (t) => t,
    tokenEmail: (t) => String(t).replace(/^user:/, ''),
    TokenLabelProvider: ({ children }) => children,
}));

const { ResourceBar } = await import('/projects/component-common.jsx');
const { ProjectResources } = await import('/projects/component-project-resources.jsx');
const { ExhaustedAboveHint } = await import('/projects/component-exhausted-above.jsx');
const { QuickStartButton } = await import('/projects/component-quick-start.jsx');
const { LlmAutoProjectNotice, LlmAutoProjectDialog } = await import('/projects/component-llm-auto-project.jsx');
const { RetireModal } = await import('/projects/modal-retire.jsx');
const { ProjectFormModal } = await import('/projects/modal-project-form.jsx');

const TOKENS = { id: 'llm-mtokens', name: 'LLM tokens', unit: 'M tokens', kind: 'window', window: '30d', default: 0, min: 0, max: 1000, provider: 'aiaas', area: 'llm', accounting: 'consumption' };
const OWNER = 'user:dennis.pfisterer@dhbw.de';
const mt = (n) => `${n} ${i18n.t('projects.resources.llm-mtokens.unit')}`;
const DAYS30 = i18n.t('projects.resources.window.30d');
const LLM_PROJECT = { id: 'p_llm', kind: 'project', name: 'LLM persönlich', status: 'approved', auto_created: 'llm' };
const PERSONAL = { id: 'b_llm', name: 'Grundversorgung LLM', status: 'approved', limit: { 'llm-mtokens': 100 }, usage: {}, auto_approve: { per_requester_limit: { 'llm-mtokens': 10 } } };

afterEach(() => { cleanup(); delete globalThis.__testApi; });

describe('a budget\'s consumption resource', () => {
    it('shows what was consumed of its limit, and what is promised only as information', () => {
        renderView(<ResourceBar resource={TOKENS} limit={100} approved={300} used={40} />);
        expect(screen.getByText(i18n.t('projects.consumptionBudget.consumedOf', { used: mt(40), limit: mt(100) }))).toBeTruthy();
        expect(screen.getByText(new RegExp(i18n.t('projects.consumptionBudget.promised', { amount: mt(300) }).replace(/[()]/g, '.')))).toBeTruthy();
        expect(screen.queryByText(i18n.t('projects.consumptionBudget.exhausted'))).toBeNull();
    });

    it('says when its limit is reached, but not for a budget passing on the limit above', () => {
        renderView(<ResourceBar resource={TOKENS} limit={100} approved={50} used={100} />);
        expect(screen.getByText(i18n.t('projects.consumptionBudget.exhausted'))).toBeTruthy();
        cleanup();
        renderView(<ResourceBar resource={TOKENS} limit={100} approved={50} used={100} inheritsLimit />);
        expect(screen.queryByText(i18n.t('projects.consumptionBudget.exhausted'))).toBeNull();
    });
});

describe('a project\'s consumption resource', () => {
    it('reads "up to X per 30 days, consumed Y"', () => {
        const node = { id: 'p', limit: { 'llm-mtokens': 10 }, bindings: { aiaas: { in_use: { 'llm-mtokens': 3 } } } };
        renderView(<ProjectResources node={node} resources={[TOKENS]} quota={node.limit} />);
        expect(screen.getByText(i18n.t('projects.resources.consumptionOf', { limit: mt(10), window: DAYS30, used: mt(3) }))).toBeTruthy();
    });

    it('says when a budget above it in view consumed its limit', async () => {
        const site = { id: 'b_site', name: 'Standort', limit: { 'llm-mtokens': 500 }, subtree_in_use: { 'llm-mtokens': 500 } };
        const course = { ...PERSONAL, parent_path: [{ id: 'b_site', name: 'Standort' }], subtree_in_use: { 'llm-mtokens': 5 } };
        globalThis.__testApi = { listEligibleForMe: async () => ({ items: [course, site], total: 2 }), listMyBudgets: async () => ({ items: [], total: 0 }) };
        const node = { id: 'p', limit: { 'llm-mtokens': 10 }, allocations: [{ id: 'a', budget_id: 'b_llm', status: 'approved', limit: { 'llm-mtokens': 10 } }] };
        renderView(<ExhaustedAboveHint node={node} resources={[TOKENS]} />);
        expect(await screen.findByText(new RegExp('Standort'))).toBeTruthy();
    });
});

describe('the quick start with LLM tokens', () => {
    it('ticks "always the maximum" where a budget with a limit per person gives them, and sends it', async () => {
        const createNode = vi.fn(async () => ({ id: 'p_new' }));
        globalThis.__testApi = { createNode, planSplit: async () => ({ parts: [{ budget_id: 'b_llm', auto_approved: { 'llm-mtokens': 10 } }] }) };
        renderView(<QuickStartButton area="llm" budgets={[PERSONAL]} scope={[TOKENS]} myProjects={[]} />);
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.quickStart.button') }));
        const box = await screen.findByLabelText(i18n.t('projects.followMax.label'));
        expect(box.checked).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.quickStart.create') }));
        await waitFor(() => expect(createNode).toHaveBeenCalled());
        expect(createNode.mock.calls[0][0]).toMatchObject({ follow_auto_approve_max: true, allocations: [{ budget_id: 'b_llm', limit: { 'llm-mtokens': 10 } }] });
    });

    it('sends it unticked when unticked, and offers nothing of it for a shared pool', async () => {
        const createNode = vi.fn(async () => ({ id: 'p_new' }));
        globalThis.__testApi = { createNode, planSplit: async () => ({ parts: [{ budget_id: 'b_llm', auto_approved: { 'llm-mtokens': 10 } }] }) };
        renderView(<QuickStartButton area="llm" budgets={[PERSONAL]} scope={[TOKENS]} myProjects={[]} />);
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.quickStart.button') }));
        fireEvent.click(await screen.findByLabelText(i18n.t('projects.followMax.label')));
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.quickStart.create') }));
        await waitFor(() => expect(createNode).toHaveBeenCalled());
        expect(createNode.mock.calls[0][0].follow_auto_approve_max).toBe(false);
        cleanup();

        const pool = { ...PERSONAL, auto_approve: { per_requester_limit: {} } };
        renderView(<QuickStartButton area="llm" budgets={[pool]} scope={[{ ...TOKENS, default: 5 }]} myProjects={[]} />);
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.quickStart.button') }));
        await screen.findByText(i18n.t('projects.quickStart.intro'));
        expect(screen.queryByLabelText(i18n.t('projects.followMax.label'))).toBeNull();
    });
});

describe('the personal LLM project', () => {
    it('offers to create it automatically again once declined', async () => {
        const resetLlmDeclined = vi.fn(async () => {});
        globalThis.__testApi = { getLlmAutoProject: async () => ({ declined: true, offer: false }), resetLlmDeclined };
        renderView(<LlmAutoProjectNotice />);
        fireEvent.click(await screen.findByRole('button', { name: i18n.t('projects.llmAutoProject.reset') }));
        await waitFor(() => expect(resetLlmDeclined).toHaveBeenCalled());
        expect(await screen.findByText(i18n.t('projects.llmAutoProject.resetDone'))).toBeTruthy();
    });

    it('says nothing while there is one, or nothing is offered and nothing was declined', async () => {
        for (const state of [{ declined: false, offer: false, project: LLM_PROJECT }, { declined: false, offer: false }]) {
            const getLlmAutoProject = vi.fn(async () => state);
            globalThis.__testApi = { getLlmAutoProject };
            renderView(<LlmAutoProjectNotice />);
            await waitFor(() => expect(getLlmAutoProject).toHaveBeenCalled());
            expect(screen.queryByRole('button')).toBeNull();
            cleanup();
        }
    });

    it('creates it with one click where the budgets give tokens at once, and links to it', async () => {
        const createLlmAutoProject = vi.fn(async () => ({ status: 'created', project: LLM_PROJECT }));
        const resetLlmDeclined = vi.fn(async () => {});
        globalThis.__testApi = { getLlmAutoProject: async () => ({ declined: false, offer: true }), createLlmAutoProject, resetLlmDeclined };
        renderView(<LlmAutoProjectNotice />);
        fireEvent.click(await screen.findByRole('button', { name: i18n.t('projects.llmAutoProject.create') }));
        expect(await screen.findByText(i18n.t('projects.llmAutoProject.created', { name: 'LLM persönlich' }))).toBeTruthy();
        expect(createLlmAutoProject).toHaveBeenCalledTimes(1);
        expect(resetLlmDeclined).not.toHaveBeenCalled();
        expect(screen.getByRole('link', { name: i18n.t('projects.llmAutoProject.open') }).getAttribute('href')).toBe('/projects?project=p_llm');
    });

    it('once declined, switches it on again and creates it in one step', async () => {
        const calls = [];
        globalThis.__testApi = {
            getLlmAutoProject: async () => ({ declined: true, offer: true }),
            resetLlmDeclined: vi.fn(async () => { calls.push('reset'); }),
            createLlmAutoProject: vi.fn(async () => { calls.push('create'); return { status: 'created', project: LLM_PROJECT }; }),
        };
        renderView(<LlmAutoProjectNotice />);
        expect(await screen.findByText(i18n.t('projects.llmAutoProject.declinedOfferText'))).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.llmAutoProject.resetAndCreate') }));
        await screen.findByText(i18n.t('projects.llmAutoProject.created', { name: 'LLM persönlich' }));
        expect(calls).toEqual(['reset', 'create']);
    });

    it('tells its owner on deleting it that none is created automatically afterwards', async () => {
        globalThis.__testApi = { release: async () => ({}) };
        const node = { id: 'p_llm', kind: 'project', name: 'LLM persönlich', owner: OWNER, status: 'approved', auto_created: 'llm', limit: { 'llm-mtokens': 10 } };
        renderView(<RetireModal opened onClose={() => {}} node={node} />, { config: { resources: [TOKENS], roles: [] } });
        expect(await screen.findByText(i18n.t('projects.retire.autoCreatedDeclines'))).toBeTruthy();
        cleanup();
        renderView(<RetireModal opened onClose={() => {}} node={{ ...node, auto_created: undefined }} />, { config: { resources: [TOKENS], roles: [] } });
        await screen.findByText(i18n.t('projects.retire.endsKeys'));
        expect(screen.queryByText(i18n.t('projects.retire.autoCreatedDeclines'))).toBeNull();
    });
});

describe('the dialog a link with ?llm-auto-project=1 opens', () => {
    const open = async (state, api = {}) => {
        globalThis.__testApi = { getLlmAutoProject: async () => state, ...api };
        renderView(<LlmAutoProjectDialog onClose={() => {}} />);
        await screen.findByText(i18n.t('projects.llmAutoProject.title'));
    };

    it('creates the project', async () => {
        const createLlmAutoProject = vi.fn(async () => ({ status: 'created', project: LLM_PROJECT }));
        await open({ declined: false, offer: true }, { createLlmAutoProject });
        expect(await screen.findByText(i18n.t('projects.llmAutoProject.dialogIntro'))).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.llmAutoProject.create') }));
        expect(await screen.findByText(i18n.t('projects.llmAutoProject.created', { name: 'LLM persönlich' }))).toBeTruthy();
        expect(createLlmAutoProject).toHaveBeenCalledTimes(1);
    });

    it('offers to switch it on again and create it where it was declined', async () => {
        await open({ declined: true, offer: true });
        expect(await screen.findByRole('button', { name: i18n.t('projects.llmAutoProject.resetAndCreate') })).toBeTruthy();
    });

    it('links to the project where there is one already', async () => {
        await open({ declined: false, offer: false, project: LLM_PROJECT });
        expect(await screen.findByText(i18n.t('projects.llmAutoProject.exists', { name: 'LLM persönlich' }))).toBeTruthy();
        expect(screen.getByRole('link', { name: i18n.t('projects.llmAutoProject.open') }).getAttribute('href')).toBe('/projects?project=p_llm');
        expect(screen.queryByRole('button', { name: i18n.t('projects.llmAutoProject.create') })).toBeNull();
    });

    it('explains that no budget gives tokens at once, with the way to a project', async () => {
        await open({ declined: false, offer: false });
        expect(await screen.findByText(i18n.t('projects.llmAutoProject.noOffer'))).toBeTruthy();
        expect(screen.getByRole('link', { name: i18n.t('projects.llmAutoProject.toStart') }).getAttribute('href')).toBe('/projects/start?for=llm');
        expect(screen.queryByRole('button', { name: i18n.t('projects.llmAutoProject.create') })).toBeNull();
    });
});

describe('"always the maximum" in the project\'s settings', () => {
    it('shows the feeding budgets and saves the hook at once', async () => {
        const base = fixtureTree().children.b_ma.items[0];
        const node = {
            ...base, parent_id: null, reason: 'Arbeit mit Sprachmodellen', limit: { 'llm-mtokens': 10 }, auto_created: 'llm',
            allocations: [{ id: 'a_llm', budget_id: 'b_llm', budget_name: 'Grundversorgung LLM', status: 'approved', limit: { 'llm-mtokens': 10 }, termination_date: base.termination_date, revision: 1 }],
        };
        const updateNode = vi.fn(async (id, body) => ({ ...node, ...body }));
        globalThis.__testApi = { updateNode, requestChange: vi.fn(async () => ({})) };
        renderView(<ProjectFormModal opened onClose={() => {}} resources={[TOKENS]} roles={['member', 'reader']}
            node={node} eligibleBudgets={[PERSONAL]} initialTab="resources-llm" />);
        expect(screen.getAllByText(i18n.t('projects.autoCreated.badge')).length).toBeGreaterThan(0);
        expect(screen.getByText(i18n.t('projects.followMax.feeding', { budgets: 'Grundversorgung LLM' }))).toBeTruthy();
        const box = screen.getByLabelText(i18n.t('projects.followMax.label'));
        expect(box.checked).toBe(false);
        fireEvent.click(box);
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.forms.saveChanges') }));
        await waitFor(() => expect(updateNode).toHaveBeenCalledWith('p_1', { follow_auto_approve_max: true }));
    });
});
