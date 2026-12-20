// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { fakeNodesApi, fixtureSkippedLevel, fixtureTree, renderView } from '/test/render-harness.jsx';
import i18n from '/i18n/index.js';

// Does each view render at all, with data in it?
//
// One question, asked once per view. Nothing here asserts layout or wording:
// that would freeze the markup and turn every design change into a test change,
// and it is not what went wrong. What went wrong, twice on 2026-08-25, is that
// a view could not render:
//
//   0.8.12-test.1  four files called formatDate() without importing it. ESLint
//                  saw it; nothing else did, and it was not run.
//   0.8.13-test.1  the tree's combine returned a Map, react-query handed back a
//                  new reference every render, Mantine's Tree re-initialised on
//                  each one and set state — "Maximum update depth exceeded".
//                  Lint, 81 unit tests and the build were all green.
//
// The second one is why these tests wait for real data instead of settling for
// an empty first paint: the loop needs a resolved query and a mounted Tree.
//
// Both were checked by putting the defect back and watching this file go red —
// a smoke test nobody has seen fail proves nothing. The first attempt did NOT
// catch the missing import, because the calls sit in the change-diff branch and
// the fixture had no pending change; that is why fixtureTree carries one now.
// The limit is worth stating plainly: this finds "the view cannot render", not
// "some branch of the view cannot render". ESLint is the tool for the second,
// and `make bump` now runs it.

vi.mock('/projects/api-nodes.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useNodesApi: () => globalThis.__testApi };
});

// The cloud-status provider asks its own questions of the same API and is
// mounted above these views in the real app; here the views only read from it.
vi.mock('/projects/cloud-status.jsx', () => ({
    useCloudStatus: () => globalThis.__cloudStatus ?? { isRoot: true, pending: 0, hasBudgets: true, ready: true, refresh: () => {} },
    CloudStatusProvider: ({ children }) => children,
}));

// Token labels resolve group tokens to display names against the role provider.
vi.mock('/projects/token-labels.jsx', () => ({
    useTokenLabels: () => ({ labelFor: (t) => t, loading: false }),
    tokenDisplay: (t) => t,
    tokenEmail: (t) => String(t).replace(/^user:/, ''),
    TokenLabelProvider: ({ children }) => children,
}));

// Workspaces: the AI service's projects, and the switch for its section, per test.
vi.mock('/gpu/api-gpu.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useGpuApi: () => globalThis.__gpuApi ?? { listProjects: async () => [] } };
});
vi.mock('/features.js', async (importOriginal) => {
    const actual = await importOriginal();
    const mocked = { ...actual };
    Object.defineProperty(mocked, 'llmEnabled', { get: () => !!globalThis.__llmEnabled, enumerable: true });
    return mocked;
});

// The AI areas the viewer sees: the real decision unless a test sets globalThis.__areas.
vi.mock('/ai-areas.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useAiAreasVisible: () => globalThis.__areas ?? actual.useAiAreasVisible() };
});

const { MyBudgetsView } = await import('/projects/view-my-budgets.jsx');
const { MyProjectsView } = await import('/projects/view-my-projects.jsx');
const { RootAdminView } = await import('/projects/root-admin-view.jsx');
const { AreaProjects } = await import('/projects/projects.jsx');
const { AreaOffersView } = await import('/projects/view-area-offers.jsx');
const { LatexOfferCard, useOffersData } = await import('/projects/view-offers.jsx');
const { overleafAccess } = await import('/latex-area.jsx');

// Offers puts the cards of the tabs "Ressourcen" (Cloud, Sprachmodelle) and the card of the page LaTeX (its access from the budgets one may request from, as Overleaf gets it) next to each other, so one test sees every area as the viewer meets them.
function Offers() {
    const data = useOffersData();
    return (
        <>
            <AreaOffersView area="cloud" />
            <AreaOffersView area="llm" />
            {!data.pending && !data.error && data.kinds.includes('latex') && (
                <LatexOfferCard access={overleafAccess(data.eligible, data.resources, data.cloudStatus.isRoot)} resources={data.resources} />
            )}
        </>
    );
}
// offersReady waits until the cards of the areas are there (they load after the catalogue and the budgets, LaTeX with its own queries).
const offersReady = (...areas) => waitFor(() => (areas.length ? areas : ['cloud']).forEach(a => expect(document.querySelector(`[data-area="${a}"]`)).not.toBeNull()));
const { budgetResultsToTreeData } = await import('/projects/component-budget-tree.jsx');
const { NavTree } = await import('/helper/tree.jsx');

// React reports a render loop by throwing, and jsdom prints the component stack
// through console.error. Both have to fail the test, or the very defect these
// tests exist for passes as noise in the output.
let consoleErrors = [];
beforeEach(() => {
    globalThis.__testApi = fakeNodesApi(fixtureTree());
    globalThis.__cloudStatus = undefined;
    consoleErrors = [];
    // The budget tree remembers what was open in localStorage, which this environment lacks: a fresh one per test, so one test's tree does not become the next one's.
    const store = new Map();
    vi.stubGlobal('localStorage', {
        getItem: k => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: k => store.delete(k),
        clear: () => store.clear(),
    });
    vi.spyOn(console, 'error').mockImplementation((...args) => { consoleErrors.push(args.join(' ')); });
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function expectNoRenderFailure() {
    const fatal = consoleErrors.filter(e =>
        /Maximum update depth|is not defined|is not a function|Cannot read/.test(e));
    expect(fatal).toEqual([]);
}

describe('the cloud project views render', () => {
    it('My Budgets shows its tree, expanded down to a project', async () => {
        renderView(<MyBudgetsView />);

        // findAllByText, not findByText: a selected node is named twice on
        // purpose, once in the tree row and once in the detail panel.
        expect(await screen.findAllByText('Organization Root')).not.toHaveLength(0);
        // The first level opens itself, so the root's child arrives without a
        // click — and reaching it means the lazy children query ran.
        expect(await screen.findAllByText('Mannheim')).not.toHaveLength(0);
        expectNoRenderFailure();
    });

    // Projects are listed in a table under the selected budget, not in the
    // tree: a budget of student projects buried the budget structure.
    it('My Budgets lists a budget\'s projects in a table, not in the tree', async () => {
        renderView(<MyBudgetsView />);
        const tree = () => within(screen.getByRole('tree'));

        await screen.findAllByText('Mannheim');
        fireEvent.click(tree().getByText('Mannheim'));

        const table = await screen.findByRole('table');
        expect(await within(table).findByText('Mein Projekt')).toBeTruthy();
        expect(within(table).getByText('Projekt mit Änderung')).toBeTruthy();
        expect(tree().queryAllByText('Mein Projekt')).toHaveLength(0);
        expectNoRenderFailure();
    });

    // The loop did not fail the first paint — it failed the renders after the
    // queries resolved. A test that stops at "something appeared" would have
    // gone green on the broken build.
    it('My Budgets settles instead of re-rendering forever', async () => {
        renderView(<MyBudgetsView />);
        await screen.findAllByText('Mannheim');

        // Let the query cache and the tree controller run to a standstill.
        await new Promise(resolve => setTimeout(resolve, 250));
        await waitFor(() => expectNoRenderFailure());
    });

    // One node, one row. The duplicate was never two nodes: the view assembles
    // its tree from two independent sources — the entries it picks for the top
    // level, and the children of whatever is expanded — and a node that lands in
    // both is simply drawn twice. Counting rows inside the tree is the direct
    // question; the detail panel names the selected node too, so counting on the
    // whole document would count that as well.
    it('draws a budget once even when its parent is not one of mine', async () => {
        globalThis.__testApi = fakeNodesApi(fixtureSkippedLevel());
        renderView(<MyBudgetsView />);

        const tree = () => within(screen.getByRole('tree'));

        // The first level opens itself. WI-Budget is managed by this caller and
        // used to be listed here as a root of its own — this is the assertion
        // the bug failed.
        await screen.findAllByText('Mannheim');
        expect(tree().queryAllByText('WI-Budget')).toHaveLength(0);

        // Its real place, one level further down. Clicking the row expands it.
        fireEvent.click(tree().getByText('Mannheim'));

        await waitFor(() => expect(tree().getAllByText('WI-Budget')).toHaveLength(1));
        expect(tree().getAllByText('Organization Root')).toHaveLength(1);
        expectNoRenderFailure();
    });

    // With "expand everything" on, collapsing a branch dropped its children's
    // query, the tree data changed, and the expand-all pass opened the branch
    // again at once: nothing could be collapsed by hand any more.
    it('lets a branch be collapsed while everything is expanded', async () => {
        renderView(<MyBudgetsView />);
        const tree = () => within(screen.getByRole('tree'));

        await waitFor(() => expect(tree().getAllByText('Mannheim')).toHaveLength(1));
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.budgets.expandAll') }));
        await screen.findByRole('button', { name: i18n.t('projects.budgets.collapseAll') });
        fireEvent.click(tree().getAllByRole('button', { name: i18n.t('projects.tree.collapse') })[0]);

        await waitFor(() => expect(tree().queryAllByText('Mannheim')).toHaveLength(0));
        await new Promise(resolve => setTimeout(resolve, 250));
        expect(tree().queryAllByText('Mannheim')).toHaveLength(0);
        expectNoRenderFailure();
    });

    // The tree comes back as it was left: a branch closed by hand stays closed on the next visit, and that closing ends "expand everything", which would reopen it.
    it('remembers the open branches and the last action across visits', async () => {
        renderView(<MyBudgetsView />);
        const tree = () => within(screen.getByRole('tree'));

        await waitFor(() => expect(tree().getAllByText('Mannheim')).toHaveLength(1));
        fireEvent.click(screen.getByRole('button', { name: i18n.t('projects.budgets.expandAll') }));
        await screen.findByRole('button', { name: i18n.t('projects.budgets.collapseAll') });
        fireEvent.click(tree().getAllByRole('button', { name: i18n.t('projects.tree.collapse') })[0]);
        await waitFor(() => expect(tree().queryAllByText('Mannheim')).toHaveLength(0));
        await screen.findByRole('button', { name: i18n.t('projects.budgets.expandAll') });
        cleanup();

        renderView(<MyBudgetsView />);
        expect(await screen.findAllByText('Organization Root')).not.toHaveLength(0);
        await new Promise(resolve => setTimeout(resolve, 250));
        expect(tree().queryAllByText('Mannheim')).toHaveLength(0);
        expect(screen.getByRole('button', { name: i18n.t('projects.budgets.expandAll') })).toBeTruthy();
        expectNoRenderFailure();
    });

    // Looking at a budget meant clicking its row, and that closed it: the tree then came back closed on every visit. The row only selects and opens; the arrow closes.
    it('selects an open branch without closing it, and remembers it open', async () => {
        renderView(<MyBudgetsView />);
        const tree = () => within(screen.getByRole('tree'));

        await waitFor(() => expect(tree().getAllByText('Mannheim')).toHaveLength(1));
        fireEvent.click(tree().getByText('Organization Root'));
        await new Promise(resolve => setTimeout(resolve, 100));
        expect(tree().getAllByText('Mannheim')).toHaveLength(1);
        cleanup();

        renderView(<MyBudgetsView />);
        await waitFor(() => expect(tree().getAllByText('Mannheim')).toHaveLength(1));
        fireEvent.click(tree().getAllByRole('button', { name: i18n.t('projects.tree.collapse') })[0]);
        await waitFor(() => expect(tree().queryAllByText('Mannheim')).toHaveLength(0));
        expectNoRenderFailure();
    });

    // The tree works by keyboard as the zones and groups do: down moves, Enter selects.
    it('moves through the budget tree by keyboard and selects with Enter', async () => {
        renderView(<MyBudgetsView />);
        const tree = () => within(screen.getByRole('tree'));
        await waitFor(() => expect(tree().getAllByText('Mannheim')).toHaveLength(1));
        const root = tree().getAllByRole('treeitem')[0];
        root.focus();
        fireEvent.keyDown(root, { key: 'ArrowDown', code: 'ArrowDown' });
        expect(document.activeElement.textContent).toContain('Mannheim');
        fireEvent.keyDown(document.activeElement, { key: 'Enter', code: 'Enter' });
        expect(await within(await screen.findByRole('table')).findByText('Mein Projekt')).toBeTruthy();
        expectNoRenderFailure();
    });

    // Search hits are a flat NavTree: each row with its funding budget below, the next page by "show more" with how many are loaded, a hit selected by click.
    it('lists the search hits flat, with their budget and a show-more row', async () => {
        const api = fakeNodesApi(fixtureTree());
        // A project has no parent (allocation_leaves): the hit names every budget paying for it, by its path.
        const hit = (id, name) => ({ id, kind: 'project', status: 'approved', name, parent_id: null, funding_budget_ids: ['b_ma'], allocations: [{ id: `a_${id}`, budget_id: 'b_ma', budget_name: 'Mannheim', budget_path: [{ id: 'b_root', name: 'Organization Root' }, { id: 'b_ma', name: 'Mannheim' }], status: 'approved', limit: { cores: 4, ram: 8 } }], limit: { cores: 4, ram: 8 }, created_at: '2026-08-02T10:00:00Z' });
        const hits = [hit('p_a', 'Treffer A'), hit('p_b', 'Treffer B'), hit('p_c', 'Treffer C')];
        api.searchNodes = vi.fn(async (q, { offset = 0 } = {}) => ({ items: offset ? hits.slice(2) : hits.slice(0, 2), total: 3 }));
        globalThis.__testApi = api;
        renderView(<MyBudgetsView />);
        await screen.findAllByText('Mannheim');

        fireEvent.change(screen.getByRole('textbox', { name: i18n.t('projects.budgets.searchLabel') }), { target: { value: 'Treffer' } });
        const list = () => within(screen.getByRole('tree', { name: i18n.t('projects.budgets.searchLabel') }));
        await waitFor(() => expect(list().getByText('Treffer A')).toBeTruthy(), { timeout: 2000 });
        expect(list().getAllByText(i18n.t('projects.tree.inBudget', { name: 'Organization Root › Mannheim' }))).toHaveLength(2);
        expect(list().getByText('(2/3)', { exact: false })).toBeTruthy();

        fireEvent.click(list().getByText(i18n.t('projects.actions.showMore')));
        await waitFor(() => expect(list().getByText('Treffer C')).toBeTruthy());
        expect(api.searchNodes).toHaveBeenLastCalledWith('Treffer', { offset: 2 });
        expect(list().queryByText(i18n.t('projects.actions.showMore'))).toBeNull();

        fireEvent.click(list().getByText('Treffer B'));
        await waitFor(() => expect(list().getByText('Treffer B').closest('[role="treeitem"]').getAttribute('aria-selected')).toBe('true'));
        expectNoRenderFailure();
    });

    it('says so while searching and where a search finds nothing', async () => {
        renderView(<MyBudgetsView />);
        await screen.findAllByText('Mannheim');
        fireEvent.change(screen.getByRole('textbox', { name: i18n.t('projects.budgets.searchLabel') }), { target: { value: 'nichts' } });
        expect(screen.getByText(i18n.t('projects.budgets.searching'))).toBeTruthy();
        expect(await screen.findByText(i18n.t('projects.budgets.noMatches'), {}, { timeout: 2000 })).toBeTruthy();
        expect(screen.queryByRole('tree')).toBeNull();
        expectNoRenderFailure();
    });

    // The requests waiting for a decision are the same flat list, worked through by keyboard as the tree is.
    it('lists what is waiting flat and selects a row by keyboard', async () => {
        const api = fakeNodesApi(fixtureTree());
        const waiting = ['Antrag Eins', 'Antrag Zwei'].map((name, i) => ({ id: `p_w${i}`, kind: 'project', status: 'pending', name, parent_id: null, funding_budget_ids: ['b_ma'], allocations: [{ id: `a_w${i}`, budget_id: 'b_ma', budget_name: 'Mannheim', status: 'pending', limit: { cores: 2, ram: 4 } }], limit: {}, owner: 'user:someone@dhbw.de', created_at: '2026-08-02T10:00:00Z' }));
        api.listToManage = async () => ({ items: waiting, total: waiting.length });
        api.getNode = async (id) => waiting.find(n => n.id === id) ?? null;
        globalThis.__testApi = api;
        renderView(<MyBudgetsView />);
        await screen.findAllByText('Mannheim');

        fireEvent.click(screen.getByText(i18n.t('projects.budgets.filterWaiting')));
        const list = () => within(screen.getByRole('tree', { name: i18n.t('projects.budgets.filterWaiting') }));
        await waitFor(() => expect(list().getAllByRole('treeitem')).toHaveLength(2));
        expect(list().getAllByText(i18n.t('projects.tree.inBudget', { name: 'Mannheim' }))).toHaveLength(2);

        const first = list().getAllByRole('treeitem')[0];
        first.focus();
        fireEvent.keyDown(first, { key: 'ArrowDown', code: 'ArrowDown' });
        expect(document.activeElement.textContent).toContain('Antrag Zwei');
        fireEvent.keyDown(document.activeElement, { key: 'Enter', code: 'Enter' });
        await waitFor(() => expect(list().getByText('Antrag Zwei').closest('[role="treeitem"]').getAttribute('aria-selected')).toBe('true'));
        expect(screen.getAllByText('Antrag Zwei').length).toBeGreaterThan(1);
        expectNoRenderFailure();
    });

    // Without a way to the next page the list only counts what it shows.
    it('ends a list that cannot page in the count alone', () => {
        const nodes = [{ id: 'p_a', kind: 'project', status: 'approved', name: 'Eins' }, { id: 'p_b', kind: 'project', status: 'approved', name: 'Zwei' }];
        renderView(<NavTree label="hits" nodes={budgetResultsToTreeData(i18n.t, nodes, { total: 5 })} />);
        expect(screen.getAllByRole('treeitem')).toHaveLength(3);
        expect(screen.getByText('2/5')).toBeTruthy();
        expect(screen.queryByText(i18n.t('projects.actions.showMore'))).toBeNull();
    });

    it('says so where nothing is waiting', async () => {
        renderView(<MyBudgetsView />);
        await screen.findAllByText('Mannheim');
        fireEvent.click(screen.getByText(i18n.t('projects.budgets.filterWaiting')));
        expect(await screen.findByText(i18n.t('projects.budgets.nothingWaiting'))).toBeTruthy();
        expectNoRenderFailure();
    });

    // A requester who manages nothing still sees where their requests would
    // draw from: the eligible budget appears in the tree, read-only — no
    // manager actions, but requesting from it is offered.
    it('shows a requestable budget read-only when the user manages nothing', async () => {
        const api = fakeNodesApi(fixtureTree());
        api.listMyBudgets = async () => ({ items: [], total: 0 });
        api.listEligibleForMe = async () => ({
            items: [{
                id: 'b_src', kind: 'budget', status: 'approved', name: 'OneIT',
                child_count: 3, limit: { cores: 32, ram: 128 },
                admin_scope: ['user:boss@dhbw.de'],
                eligible_requesters: ['user:dennis.pfisterer@dhbw.de'],
                usage: { approved: { limit: { cores: 8, ram: 16 }, node_ids: [] } },
                created_at: '2026-08-01T10:00:00Z',
            }],
            total: 1,
        });
        globalThis.__testApi = api;
        renderView(<MyBudgetsView />);

        expect(await screen.findAllByText('OneIT')).not.toHaveLength(0);
        expect(screen.queryByRole('button', { name: /Edit/ })).toBeNull();
        expect(screen.getAllByRole('button', { name: i18n.t('projects.actions.requestBudget') }).length).toBeGreaterThan(0);
        expectNoRenderFailure();
    });

    // Somebody who may request sub-budgets but runs none of their own: the page starts with the way to a request and the requests made so far, pending ones included, whoever manages them now.
    it('starts with the sub-budget request and the own requests for a requester', async () => {
        globalThis.__cloudStatus = { isRoot: false, pending: 0, hasBudgets: true, canRequestBudgets: true, ready: true, refresh: () => {} };
        const api = fakeNodesApi(fixtureTree());
        const source = {
            id: 'b_src', kind: 'budget', status: 'approved', name: 'OneIT', parent_id: 'root',
            limit: { cores: 32, ram: 128 }, admin_scope: ['user:boss@dhbw.de'],
            eligible_requesters: ['user:dennis.pfisterer@dhbw.de'], allow_sub_budget_requests: true,
            auto_approve: {}, created_at: '2026-08-01T10:00:00Z',
        };
        api.listEligibleForMe = async () => ({ items: [source], total: 1 });
        api.listMyBudgets = async () => ({
            items: [{
                id: 'b_mine', kind: 'budget', status: 'pending', name: 'Mein Teilbudget', parent_id: 'b_src', parent_name: 'OneIT',
                limit: { cores: 4 }, admin_scope: ['user:dennis.pfisterer@dhbw.de'], created_by: 'Dennis.Pfisterer@dhbw.de',
                created_at: '2026-08-02T10:00:00Z',
            }],
            total: 1,
        });
        globalThis.__testApi = api;
        renderView(<MyBudgetsView />);

        expect(await screen.findByText(i18n.t('projects.budgets.myRequests'))).toBeDefined();
        expect(screen.getAllByText('Mein Teilbudget').length).toBeGreaterThan(0);
        expect(screen.getByText(i18n.t('projects.budgets.requestedFrom', { name: 'OneIT' }))).toBeDefined();
        expect(screen.getAllByRole('button', { name: i18n.t('projects.actions.requestBudget') })).toHaveLength(1);
        expect(screen.queryByText(i18n.t('projects.budgets.noneCanRequest'))).toBeNull();
        expectNoRenderFailure();
    });

    it('My Projects renders its cards', async () => {
        renderView(<MyProjectsView />);
        expect(await screen.findByText('Mein Projekt')).toBeDefined();
        expectNoRenderFailure();
    });

    it('My Projects shows a project the viewer is only a member of, read-only', async () => {
        const api = globalThis.__testApi;
        const listMine = api.listMine;
        api.listMine = async () => {
            const page = await listMine();
            const shared = { ...page.items[0], id: 'p_shared', name: 'Geteiltes Projekt', owner: 'user:someone@dhbw.de', admin_scope: [], viewer_relation: 'member', authorized_users: [{ token: 'user:dennis.pfisterer@dhbw.de', role: 'member' }], members_hidden: 23, history: undefined };
            return { items: [shared], total: 1 };
        };
        renderView(<MyProjectsView />);
        expect(await screen.findByText('Geteiltes Projekt')).toBeDefined();
        expect(screen.queryByRole('button', { name: i18n.t('projects.v2.action.edit') })).toBeNull();
        expect(screen.queryByText(i18n.t('projects.v2.action.release'))).toBeNull();
        expect(screen.getByRole('button', { name: i18n.t('projects.v2.action.details') })).toBeDefined();
        expect(screen.queryByText(i18n.t('projects.myProjects.none'))).toBeNull();
        // Who else works in it stays hidden: a count instead of the list.
        expect(screen.getByText(i18n.t('projects.v2.othersMembers', { count: 23 }), { exact: false })).toBeDefined();
        expectNoRenderFailure();
    });

    it('My Projects under Workspaces offers to start a workspace of a project the AI service knows', async () => {
        // A Workspaces project: its tile's first button starts a workspace.
        const WS = { id: 'ws-vcpu-hours', name: 'Workspace CPU', unit: 'vCPU h', kind: 'window', window: '30d', provider: 'aiaas', area: 'workspaces' };
        const { items } = await globalThis.__testApi.listMine();
        const node = { ...items.find(n => n.name === 'Mein Projekt'), limit: { 'ws-vcpu-hours': 100 }, pending: null, allocations: [] };
        globalThis.__testApi.listMine = async () => ({ items: [node], total: 1 });
        globalThis.__llmEnabled = true;
        globalThis.__gpuApi = { listProjects: async () => [{ slug: 'mein-projekt', tree_node: node.id, profiles: ['cpu'], limits: {} }] };
        try {
            renderView(<MyProjectsView area="workspaces" />, { config: { resources: [WS], roles: ['member'], caps: [] } });
            const start = await screen.findByRole('button', { name: i18n.t('projects.v2.action.start') });
            fireEvent.click(start);
            await waitFor(() => expect(window.location.pathname + window.location.search).toMatch(/\/workspaces\/servers\/start\?project=mein-projekt$/));
            expectNoRenderFailure();
        } finally {
            globalThis.__llmEnabled = undefined;
            globalThis.__gpuApi = undefined;
        }
    });

    describe('running workspaces on the tile', () => {
        async function setup(servers) {
            const { items } = await globalThis.__testApi.listMine();
            const node = { ...items.find(n => n.name === 'Mein Projekt'), limit: {}, pending: null, allocations: [] };
            globalThis.__testApi.listMine = async () => ({ items: [node], total: 1 });
            globalThis.__llmEnabled = true;
            globalThis.__areas = { llm: {}, workspaces: 'member', llmArea: null, anyVisible: true };
            globalThis.__gpuApi = { listProjects: async () => [{ slug: 'kurs-gpu', tree_node: node.id, profiles: ['cpu'], limits: {} }], listServers: async () => servers };
        }
        afterEach(() => {
            globalThis.__llmEnabled = undefined;
            globalThis.__gpuApi = undefined;
            globalThis.__areas = undefined;
        });

        it('the tile shows "1 eigene aktiv" as a link to the project\'s active workspaces', async () => {
            await setup([{ name: 'kurs-gpu', project: 'kurs-gpu', ready: true }, { name: 'x', project: 'other', ready: true }]);
            renderView(<MyProjectsView area="workspaces" />);
            const link = await screen.findByRole('link', { name: i18n.t('projects.v2.activeOwn', { count: 1 }) });
            expect(link.getAttribute('href')).toMatch(/\/workspaces\/servers\?project=kurs-gpu$/);
            expectNoRenderFailure();
        });

        it('without a running server the tile says nothing', async () => {
            await setup([]);
            const asked = vi.fn(async () => []);
            globalThis.__gpuApi.listServers = asked;
            renderView(<MyProjectsView area="workspaces" />);
            await screen.findByText('Mein Projekt');
            await waitFor(() => expect(asked).toHaveBeenCalled());
            expect(screen.queryByRole('link', { name: i18n.t('projects.v2.activeOwn', { count: 1 }) })).toBeNull();
        });
    });

    it('Root Admin renders', async () => {
        renderView(<RootAdminView />);
        await waitFor(() => expectNoRenderFailure());
    });
});

// The views with the unified tiles, the project's dialog, the budget sections and "Meine Ressourcen".
describe('the tiles, the project dialog and Meine Ressourcen render', () => {

    it('AreaProjects shows the list with tiles', async () => {
        renderView(<AreaProjects area="cloud" />);
        expect(await screen.findByText(i18n.t('projects.v2.viewCards'))).toBeDefined();
    });

    it('My Projects shows tiles with "Bearbeiten" and "Mehr"; the name opens the edit dialog, as "Bearbeiten" does', async () => {
        renderView(<MyProjectsView area="cloud" />);
        const name = await screen.findByText('Mein Projekt');
        expect(screen.getAllByRole('button', { name: i18n.t('projects.v2.more') }).length).toBeGreaterThan(0);
        fireEvent.click(name);
        const dialog = await screen.findByRole('dialog');
        // The edit dialog: fields to change, and the history as one of its tabs.
        expect(within(dialog).getAllByRole('textbox').length).toBeGreaterThan(0);
        expect(within(dialog).getAllByText(i18n.t('projects.inspect.tabHistory')).length).toBeGreaterThan(0);
        expectNoRenderFailure();
    });

    it('"Details" of a project a member works in opens the read-only dialog, without the history', async () => {
        const api = globalThis.__testApi;
        const listMine = api.listMine;
        api.listMine = async () => {
            const page = await listMine();
            const shared = { ...page.items[0], id: 'p_shared', name: 'Geteiltes Projekt', owner: 'user:someone@dhbw.de', admin_scope: [], viewer_relation: 'member', authorized_users: [{ token: 'user:dennis.pfisterer@dhbw.de', role: 'member' }], members_hidden: 23, history: undefined };
            return { items: [shared], total: 1 };
        };
        renderView(<MyProjectsView area="cloud" />);
        await screen.findByText('Geteiltes Projekt');
        fireEvent.click(screen.getAllByRole('button', { name: i18n.t('projects.v2.action.details') })[0]);
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText(i18n.t('projects.inspect.titleProject', { name: 'Geteiltes Projekt' }))).toBeDefined();
        expect(within(dialog).queryAllByRole('textbox')).toHaveLength(0);
        expect(within(dialog).queryByText(i18n.t('projects.inspect.tabHistory'))).toBeNull();
        expectNoRenderFailure();
    });

    it('My Projects shows the list', async () => {
        localStorage.setItem('self-service.projects.view', JSON.stringify('list'));
        renderView(<MyProjectsView area="cloud" />);
        const table = await screen.findByRole('table');
        expect(await within(table).findByText('Mein Projekt')).toBeDefined();
        expectNoRenderFailure();
    });

    it('My Budgets shows the sections and the table with bars', async () => {
        renderView(<MyBudgetsView />);
        const tree = () => within(screen.getByRole('tree'));
        await screen.findAllByText('Mannheim');
        fireEvent.click(tree().getByText('Mannheim'));
        expect(await screen.findByText(i18n.t('projects.v2.budget.showEmpty'))).toBeDefined();
        const table = await screen.findByRole('table', {}, { timeout: 3000 }).catch(() => null);
        if (table) expect(await within(table).findByText('Mein Projekt')).toBeDefined();
        await waitFor(() => expectNoRenderFailure());
    });

    it('"Meine Ressourcen" renders one card per area with the sums unfolded; Details folds them, the budgets open on a click', async () => {
        const roots = (await globalThis.__testApi.listMyBudgets()).items;
        globalThis.__testApi.listMyBudgets = async () => ({ items: [], total: 0 });
        globalThis.__testApi.listEligibleForMe = async () => ({ items: roots.map(b => ({ ...b, auto_approve: { per_requester_limit: {} } })), total: roots.length });
        renderView(<Offers />);
        const toggles = await screen.findAllByRole('button', { name: i18n.t('projects.v2.offers.details') });
        const cards = await screen.findAllByText(i18n.t('projects.v2.offers.now'));
        expect(cards).toHaveLength(toggles.length);
        // A pool gives at once all it has free: "mit Antrag" would say the same and is left out.
        expect(screen.queryAllByText(i18n.t('projects.v2.offers.ask'))).toHaveLength(0);
        fireEvent.click(screen.getAllByText(i18n.t('projects.v2.offers.fromBudgets', { count: roots.length }))[0]);
        expect(await screen.findAllByText(i18n.t('projects.v2.offers.onlyHere'))).not.toHaveLength(0);
        expect(screen.getAllByText(i18n.t('projects.v2.offers.status.now')).length).toBeGreaterThan(0);
        expect(screen.queryAllByText(i18n.t('projects.v2.offers.split'))).toHaveLength(roots.length > 1 ? cards.length : 0);
        expectNoRenderFailure();
    });

    // The areas of the catalogue as the portal has them: Cloud from the cores, LaTeX from its compile time, Sprachmodelle with the AI service.
    const LATEX_CONFIG = {
        resources: [
            { id: 'cores', name: 'Cores', default: 4, min: 1, max: 64 },
            { id: 'latex-compile-seconds', provider: 'latex', area: 'latex', kind: 'rate', default: 180, max: 240 },
            { id: 'latex-storage-mb', provider: 'latex', area: 'latex', default: 1024, max: 2048 },
            { id: 'latex-ai', provider: 'latex', area: 'latex', kind: 'bool', default: 1 },
            { id: 'llm-mtokens', name: 'LLM tokens', unit: 'M tokens', kind: 'window', window: '30d', default: 0, min: 0, max: 1000, provider: 'aiaas', area: 'llm', accounting: 'consumption' },
        ],
        roles: ['member'],
    };
    const cardOf = (kind) => within(document.querySelector(`[data-area="${kind}"]`));
    const openDetails = (kind) => fireEvent.click(cardOf(kind).getByRole('button', { name: i18n.t('projects.v2.offers.details') }));

    it('"Meine Ressourcen" shows every area as a card, without access saying how to get it and offering nothing to do', async () => {
        globalThis.__cloudStatus = { isRoot: false, pending: 0, hasBudgets: false, ready: true, refresh: () => {} };
        globalThis.__testApi.listMyBudgets = async () => ({ items: [], total: 0 });
        renderView(<Offers />, { config: LATEX_CONFIG });
        await offersReady('cloud', 'latex');
        // Without the AI service no card for Sprachmodelle, as in the navigation.
        expect(document.querySelector('[data-area="llm"]')).toBeNull();
        expect(cardOf('cloud').getByText(i18n.t('projects.v2.offers.status.none'))).toBeDefined();
        expect(cardOf('cloud').getByText(i18n.t('projects.v2.offers.noAccess'))).toBeDefined();
        expect(cardOf('latex').getByText(i18n.t('projects.v2.offers.status.none'))).toBeDefined();
        expect(cardOf('latex').getByText(i18n.t('projects.v2.offers.latex.noAccess'))).toBeDefined();
        expect(screen.queryByRole('button', { name: i18n.t('projects.v2.offers.create') })).toBeNull();
        expect(screen.queryByText(i18n.t('projects.myProjects.none'))).toBeNull();
        expectNoRenderFailure();
    });

    it('"Meine Ressourcen" for a root admin without budgets to request from: LaTeX ready to use with short values, Cloud through the own budgets', async () => {
        globalThis.__cloudStatus = { isRoot: true, pending: 0, hasBudgets: true, ready: true, refresh: () => {} };
        renderView(<Offers />, { config: LATEX_CONFIG });
        await offersReady('cloud', 'latex');
        const latex = cardOf('latex');
        expect(latex.getByText(i18n.t('projects.v2.offers.status.now'))).toBeDefined();
        expect(latex.getByText(i18n.t('projects.v2.offers.latexNoProject'))).toBeDefined();
        expect(latex.getByText(i18n.t('projects.v2.offers.latex.compileValue', { seconds: 240 }))).toBeDefined();
        expect(latex.getByText(i18n.t('projects.v2.offers.latex.storageValue', { mb: 2048 }))).toBeDefined();
        expect(latex.getByText(i18n.t('projects.v2.offers.latex.yes'))).toBeDefined();
        // Folded, one line stands for the details.
        openDetails('latex');
        expect(latex.getByText([i18n.t('projects.v2.offers.latex.summaryCompile', { seconds: 240 }), i18n.t('projects.v2.offers.latex.storageValue', { mb: 2048 }), i18n.t('projects.v2.offers.latex.summaryAi')].join(' · '))).toBeDefined();
        expect(cardOf('cloud').getByText(i18n.t('projects.v2.offers.status.own'))).toBeDefined();
        expect(cardOf('cloud').getByRole('button', { name: i18n.t('projects.v2.offers.create') })).toBeDefined();
        expect(screen.queryByText(i18n.t('projects.myProjects.none'))).toBeNull();
        expectNoRenderFailure();
    });

    it('"Meine Ressourcen" counts a budget one may request from even where one manages it too (a root admin manages every budget)', async () => {
        globalThis.__cloudStatus = { isRoot: true, pending: 0, hasBudgets: true, ready: true, refresh: () => {} };
        globalThis.__llmEnabled = true;
        const llmBudget = { id: 'b_llm', kind: 'budget', name: 'Grundversorgung LLM', status: 'approved', limit: { 'llm-mtokens': 100 }, usage: {}, available_resources: ['llm-mtokens'], auto_approve: { per_requester_limit: { 'llm-mtokens': 10 } } };
        globalThis.__testApi.listMyBudgets = async () => ({ items: [llmBudget], total: 1 });
        globalThis.__testApi.listEligibleForMe = async () => ({ items: [llmBudget], total: 1 });
        try {
            renderView(<Offers />, { config: LATEX_CONFIG });
            await offersReady();
            const llm = cardOf('llm');
            expect(llm.getByText(i18n.t('projects.v2.offers.status.now'))).toBeDefined();
            expect(llm.getByText(i18n.t('projects.v2.offers.fromBudgets', { count: 1 }))).toBeDefined();
            expect(llm.queryByText(i18n.t('projects.v2.offers.ownOnly'))).toBeNull();
            expectNoRenderFailure();
        } finally {
            globalThis.__llmEnabled = undefined;
        }
    });

    it('"Meine Ressourcen": Sprachmodelle with tokens at once offers the personal LLM project, after declining switched on again; a budget on request only says so', async () => {
        globalThis.__cloudStatus = { isRoot: false, pending: 0, hasBudgets: false, ready: true, refresh: () => {} };
        globalThis.__llmEnabled = true;
        globalThis.__testApi.listMyBudgets = async () => ({ items: [], total: 0 });
        globalThis.__testApi.listEligibleForMe = async () => ({ items: [
            { id: 'b_llm', kind: 'budget', name: 'Grundversorgung LLM', status: 'approved', limit: { 'llm-mtokens': 100 }, usage: {}, available_resources: ['llm-mtokens'], auto_approve: { per_requester_limit: { 'llm-mtokens': 10 } } },
            { id: 'b_cloud', kind: 'budget', name: 'Kurs', status: 'approved', limit: { cores: 8 }, usage: {}, available_resources: ['cores'] },
        ], total: 2 });
        globalThis.__testApi.getLlmAutoProject = async () => ({ declined: true, offer: true });
        try {
            renderView(<Offers />, { config: LATEX_CONFIG });
            await offersReady();
            const llm = cardOf('llm');
            expect(llm.getByText(i18n.t('projects.v2.offers.status.now'))).toBeDefined();
            expect(llm.getByText(i18n.t('projects.v2.offers.consumptionNote'))).toBeDefined();
            expect(await llm.findByRole('button', { name: i18n.t('projects.llmAutoProject.resetAndCreate') })).toBeDefined();
            expect(llm.queryByRole('button', { name: i18n.t('projects.v2.offers.create') })).toBeNull();
            expect(document.querySelector('[data-area="llm"] [data-summary]')).toBeNull();
            openDetails('llm');
            expect(document.querySelector('[data-area="llm"] [data-summary]').textContent).toMatch(new RegExp(`^${i18n.t('projects.v2.offers.summaryNow', { items: '' })}10 .*${i18n.t('projects.v2.perWindow', { window: '' }).trim()}`));
            expect(cardOf('cloud').getByText(i18n.t('projects.v2.offers.status.request'))).toBeDefined();
            expect(cardOf('cloud').getByRole('button', { name: i18n.t('projects.v2.offers.create') })).toBeDefined();
            // One budget each: nothing to split.
            expect(screen.queryByText(i18n.t('projects.v2.offers.split'))).toBeNull();
            expectNoRenderFailure();
        } finally {
            globalThis.__llmEnabled = undefined;
        }
    });
    it('"Meine Ressourcen" starts with the details open and remembers per area whether they are folded, also after the page is left and opened again', async () => {
        globalThis.__cloudStatus = { isRoot: true, pending: 0, hasBudgets: true, ready: true, refresh: () => {} };
        renderView(<Offers />, { config: LATEX_CONFIG });
        await offersReady('cloud', 'latex');
        expect(cardOf('latex').getByText(i18n.t('projects.v2.offers.latex.compile'))).toBeDefined();
        openDetails('latex');
        expect(cardOf('latex').queryByText(i18n.t('projects.v2.offers.latex.compile'))).toBeNull();
        cleanup();
        renderView(<Offers />, { config: LATEX_CONFIG });
        await offersReady('cloud', 'latex');
        expect(cardOf('latex').queryByText(i18n.t('projects.v2.offers.latex.compile'))).toBeNull();
        expect(cardOf('latex').getByRole('button', { name: i18n.t('projects.v2.offers.details') }).getAttribute('aria-expanded')).toBe('false');
        expectNoRenderFailure();
    });

    it('"Meine Ressourcen" shows "mit Antrag" only where a budget takes requests beyond its auto-approve and that gives more', async () => {
        globalThis.__cloudStatus = { isRoot: false, pending: 0, hasBudgets: false, ready: true, refresh: () => {} };
        globalThis.__testApi.listMyBudgets = async () => ({ items: [], total: 0 });
        const autoOnly = { id: 'b_auto', kind: 'budget', name: 'Nur automatisch', status: 'approved', limit: { cores: 100 }, usage: {}, available_resources: ['cores'], auto_approve: { per_requester_limit: { cores: 2 } }, allow_requests_beyond_auto_approve: false };
        globalThis.__testApi.listEligibleForMe = async () => ({ items: [autoOnly], total: 1 });
        renderView(<Offers />, { config: LATEX_CONFIG });
        await offersReady();
        const cloud = cardOf('cloud');
        expect(cloud.getByText(i18n.t('projects.v2.offers.status.now'))).toBeDefined();
        expect(cloud.getByText(i18n.t('projects.v2.offers.now'))).toBeDefined();
        expect(cloud.queryByText(i18n.t('projects.v2.offers.ask'))).toBeNull();
        openDetails('cloud');
        expect(cloud.getByText(new RegExp(`^${i18n.t('projects.v2.offers.summaryNow', { items: '' })}2 `))).toBeDefined();
        // Unfolded again, as the renders below expect it (the browser remembers).
        openDetails('cloud');
        cleanup();

        // The same budget taking requests beyond: the column is there, with the budget's free room.
        globalThis.__testApi.listEligibleForMe = async () => ({ items: [{ ...autoOnly, allow_requests_beyond_auto_approve: true }], total: 1 });
        renderView(<Offers />, { config: LATEX_CONFIG });
        await offersReady();
        expect(cardOf('cloud').getByText(i18n.t('projects.v2.offers.ask'))).toBeDefined();
        cleanup();

        // Nothing at once, and nothing beyond taken: neither "Nur mit Antrag" nor a "mit Antrag" part.
        globalThis.__testApi.listEligibleForMe = async () => ({ items: [{ ...autoOnly, auto_approve: { per_requester_limit: { cores: 0 } } }], total: 1 });
        renderView(<Offers />, { config: LATEX_CONFIG });
        await offersReady();
        expect(cardOf('cloud').queryByText(i18n.t('projects.v2.offers.status.request'))).toBeNull();
        openDetails('cloud');
        expect(cardOf('cloud').getByText(i18n.t('projects.v2.offers.summaryNothing'))).toBeDefined();
        expectNoRenderFailure();
    });
});
