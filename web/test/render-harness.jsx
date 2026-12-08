import { render } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import './jsdom-stubs.js';
// Initialises i18next once for every test: a component calling t() without it
// renders bare keys, which would pass a smoke test and fail in the browser.
import '/i18n/index.js';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthContext } from '/providers/auth.jsx';
import { ConfirmProvider } from '/providers/confirm.jsx';
import { ErrorModalProvider } from '/providers/error-modal.jsx';
import { ProjectConfigContext } from '/projects/projects.jsx';

// The scaffolding a view needs to render at all: the providers it reads from,
// and a query client that fails fast.
//
// Deliberately thin. This is not a place to assert what a view LOOKS like —
// that would freeze the markup and make every layout change a test change. It
// answers one question: does this thing render without throwing. Both of the
// releases that broke on 2026-08-25 failed exactly that question while lint,
// the unit tests and the build were all green.

// retry: false — a test must not sit through three backoffs for a mock that was
// always going to reject. gcTime: Infinity keeps the cache from being collected
// mid-assertion.
export function testQueryClient() {
    return new QueryClient({
        defaultOptions: {
            queries: { retry: false, gcTime: Infinity },
            mutations: { retry: false },
        },
        // The default logger prints every rejected query; a test that EXPECTS a
        // failure would then bury the real output.
        logger: { log: () => {}, warn: () => {}, error: () => {} },
    });
}

const USER = { profile: { email: 'dennis.pfisterer@dhbw.de', name: 'Test User' }, access_token: 't' };

// The caps the AI service declares (/v1/config caps), as os-mgt delivers them: what the budget dialog renders generically.
export const CAPS = [
    { id: 'release-cpu-idle-open', name: 'Idle with open tab', provider: 'aiaas', area: 'workspaces', group: 'Release times CPU', unit: 'min', min: 1, max: 1440 },
    { id: 'release-cpu-idle-closed', name: 'Idle without tab', provider: 'aiaas', area: 'workspaces', group: 'Release times CPU', unit: 'min', min: 1, max: 1440 },
    { id: 'release-cpu-max-hours', name: 'Upper bound', provider: 'aiaas', area: 'workspaces', group: 'Release times CPU', unit: 'h', min: 1, max: 720 },
    { id: 'release-gpu-idle-open', name: 'Idle with open tab', provider: 'aiaas', area: 'workspaces', group: 'Release times GPU', unit: 'min', min: 1, max: 1440 },
    { id: 'release-gpu-idle-closed', name: 'Idle without tab', provider: 'aiaas', area: 'workspaces', group: 'Release times GPU', unit: 'min', min: 1, max: 1440 },
    { id: 'release-gpu-max-hours', name: 'Upper bound', provider: 'aiaas', area: 'workspaces', group: 'Release times GPU', unit: 'h', min: 1, max: 720, unbounded: true },
    { id: 'workspace-scratch-gb', name: 'Local storage per workspace', provider: 'aiaas', area: 'workspaces', group: 'Workspaces', unit: 'GB', min: 1, max: 200 },
    { id: 'batch-priority', name: 'Priority of batch jobs', provider: 'aiaas', area: 'workspaces', group: 'Batch jobs', min: 0, max: 1, choices: ['preemptible', 'guaranteed'] },
    { id: 'batch-jobs-per-person', name: 'Jobs per person', provider: 'aiaas', area: 'workspaces', group: 'Batch jobs', min: 1, max: 100, grant: true, together: 'batch-jobs', default: 2 },
    { id: 'batch-max-hours', name: 'Longest run', provider: 'aiaas', area: 'workspaces', group: 'Batch jobs', unit: 'h', min: 1, max: 24, grant: true, together: 'batch-jobs', default: 4 },
];

// What GET /v1/estimate/options answers, trimmed to what the estimator form reads.
export const ESTIMATE_OPTIONS = {
    profiles_version: '2026-11-25',
    tools: [
        { id: 'chat', name: 'Chat im Browser (LibreChat)', model: 'chat-default' },
        { id: 'code', name: 'Code-Assistent (Positron, VS Code, Continue)', model: 'code' },
    ],
    workspace_kinds: [
        { id: 'cpu', name_de: 'CPU', name_en: 'CPU', vcpu: 0.5, ram_gb: 2, gpus: 0 },
        { id: 'gpu', name_de: 'GPU', name_en: 'GPU', vcpu: 1, ram_gb: 2, gpus: 1 },
    ],
    flavors: [
        { id: 'f-small', name: 'm1.small', vcpus: 1, ram_mb: 2048, disk_gb: 20, public: true },
        { id: 'f-large', name: 'm1.large', vcpus: 4, ram_mb: 8192, disk_gb: 40, public: true },
    ],
    flavors_available: true,
    gpu_classes: ['l4'],
    describe_enabled: true,
};

const CONFIG = {
    resources: [
        { id: 'cores', name: 'Cores', default: 4, min: 1, max: 64 },
        { id: 'ram', name: 'RAM', unit: 'GB', default: 8, min: 1, max: 256 },
    ],
    roles: ['member', 'reader'],
    caps: CAPS,
};

export function renderView(ui, { config = CONFIG, user = USER } = {}) {
    const client = testQueryClient();
    const result = render(
        <MantineProvider>
            <QueryClientProvider client={client}>
                <AuthContext.Provider value={{ user, loading: false }}>
                    <ErrorModalProvider>
                        <ConfirmProvider>
                            <ProjectConfigContext.Provider value={config}>
                                {ui}
                            </ProjectConfigContext.Provider>
                        </ConfirmProvider>
                    </ErrorModalProvider>
                </AuthContext.Provider>
            </QueryClientProvider>
        </MantineProvider>,
    );
    return { ...result, client };
}

// A budget tree deep enough to exercise the parts that broke: a root with
// children, a branch below it, and a leaf carrying the dates and the measured
// usage that the cards format.
export function fixtureTree() {
    // The API counts budgets and projects separately: the tree expands into
    // the first, the project table lists the second.
    const budget = (id, parentId, name, budgets, projects = 0) => ({
        id, parent_id: parentId, kind: 'budget', status: 'approved', name,
        child_count: budgets + projects, child_budget_count: budgets, child_project_count: projects,
        limit: { cores: 32, ram: 128 },
        admin_scope: ['user:dennis.pfisterer@dhbw.de'],
        usage: { approved: { limit: { cores: 8, ram: 16 }, node_ids: [] } },
        created_at: '2026-08-01T10:00:00Z',
    });
    const project = (id, parentId, name, extra = {}) => ({
        id, parent_id: parentId, kind: 'project', status: 'approved', name,
        child_count: 0, limit: { cores: 4, ram: 8 },
        bindings: { openstack: { external_id: 'os-1', in_use: { cores: 2, ram: 4 } } },
        owner: 'user:dennis.pfisterer@dhbw.de',
        created_at: '2026-08-02T10:00:00Z',
        termination_date: '2027-03-31',
        authorized_users: [{ token: 'user:someone@dhbw.de', role: 'member' }],
        history: [{ timestamp: '2026-08-02T10:00:00Z', event: 'created', actor: 'dennis.pfisterer@dhbw.de', status_to: 'pending' }],
        ...extra,
    });

    // A project with a change waiting, so the diff block renders too. Without
    // one, whole branches of the cards are never reached — that is not a
    // hypothetical: the missing-import release only broke inside them, and a
    // fixture of plain approved projects would have gone green on it.
    const changing = project('p_2', 'b_ma', 'Projekt mit Änderung', {
        status: 'change_pending',
        pending: {
            limit: { cores: 8, ram: 16 },
            termination_date: '2027-09-30',
            authorized_users: [
                { token: 'user:someone@dhbw.de', role: 'reader' },
                { token: 'user:neu@dhbw.de', role: 'member' },
            ],
        },
    });

    return {
        roots: [budget('b_root', null, 'Organization Root', 1)],
        children: {
            b_root: { items: [budget('b_ma', 'b_root', 'Mannheim', 0, 2)], total: 1 },
            b_ma: { items: [project('p_1', 'b_ma', 'Mein Projekt'), changing], total: 2 },
        },
    };
}

// The staging shape from 2026-08-25: the caller manages the root and a budget
// two levels below it, but NOT the faculty budget in between. my-budgets hands
// back the two managed ones and nothing else, so the view has to decide from the
// ancestor chain alone which of them belongs at the top.
//
// `managed` is what my-budgets answers; `children` is what expanding returns,
// and it contains the in-between node the caller cannot see in their own list.
export function fixtureSkippedLevel() {
    const budget = (id, parentId, name, childCount, ancestors) => ({
        id, parent_id: parentId, kind: 'budget', status: 'approved', name,
        child_count: childCount, limit: { cores: 32, ram: 128 },
        ancestor_ids: ancestors,
        admin_scope: ['user:dennis.pfisterer@dhbw.de'],
        usage: { approved: { limit: { cores: 8, ram: 16 }, node_ids: [] } },
        created_at: '2026-08-01T10:00:00Z',
    });

    const root = budget('b_root', null, 'Organization Root', 1, []);
    const mannheim = budget('b_ma', 'b_root', 'Mannheim', 1, ['b_root']);
    const wi = budget('b_wi', 'b_ma', 'WI-Budget', 0, ['b_root', 'b_ma']);

    return {
        // Mannheim is deliberately absent: it belongs to someone else.
        roots: [root, wi],
        children: {
            b_root: { items: [mannheim], total: 1 },
            b_ma: { items: [wi], total: 1 },
        },
    };
}

// The api-nodes facade, answering from a fixture. Every method the views call
// has to exist here: a missing one shows up as "not a function" during render,
// which is the failure mode this harness is for.
//
// Since allocation_leaves a project is not in the tree: each budget paying for
// it holds an allocation. The fixture keeps every project under the budget that
// pays for it; the facade answers the way the API does — a project with its
// allocations (here the one), a budget's table with the allocations, each
// carrying its project.
export function asProject(p) {
    if (p?.kind !== 'project' || p.status === 'imported') return p;
    return {
        ...p,
        funding_budget_ids: [p.parent_id],
        allocations: p.allocations ?? [{
            id: `a_${p.id}`, budget_id: p.parent_id, budget_name: p.parent_name, status: p.status,
            limit: p.limit, pending: p.pending, termination_date: p.termination_date, revision: 1,
        }],
    };
}

export function asAllocationRow(p) {
    const project = asProject(p);
    if (project === p && p.kind !== 'project') return p;
    const a = project.allocations[0];
    return {
        id: a.id, kind: 'allocation', parent_id: p.parent_id, project_id: p.id, name: p.name, owner: p.owner,
        status: a.status, limit: a.limit, pending: a.pending, termination_date: a.termination_date, revision: a.revision,
        project,
    };
}

export function fakeNodesApi(tree = fixtureTree()) {
    const page = (items) => ({ items, total: items.length });
    const all = [...tree.roots, ...Object.values(tree.children).flatMap(p => p.items)];
    const byId = Object.fromEntries(all.map(n => [n.id, asProject(n)]));

    return {
        getConfig: async () => CONFIG,
        getNode: async (id) => byId[id] ?? null,
        // Honours the kind filter the way the API does: the tree asks for
        // budgets, the project table for projects — and gets their allocations.
        listChildren: async (id, { kind } = {}) => {
            const items = (tree.children[id]?.items ?? []).filter(n => !kind || n.kind === kind)
                .map(n => (kind === 'project' ? asAllocationRow(n) : n));
            return { items, total: items.length };
        },
        searchNodes: async () => page([]),
        listMine: async () => page(all.filter(n => n.kind === 'project').map(asProject)),
        listMyBudgets: async () => page(tree.roots),
        listEligibleForMe: async () => page([]),
        listEligibleForOwner: async () => page([]),
        listToManage: async () => page([]),
        countToManage: async () => 0,
        countMyBudgets: async () => tree.roots.length,
        countEligible: async () => 0,
        searchIdentities: async () => [],
        searchPrincipalDetails: async () => [],
        searchPrincipals: async () => [],
        getActAs: async () => null,
        getReconcilerStatus: async () => ({ enabled: false }),
        planSplit: async () => ({ parts: [] }),
        getLlmAutoProject: async () => ({ declined: false, offer: false }),
        resetLlmDeclined: async () => {},
        createLlmAutoProject: async () => ({ status: 'no_offer' }),
        estimateOptions: async () => ESTIMATE_OPTIONS,
        estimate: async () => ({ input: {}, result: { limit: {}, assumptions: [], warnings: [], profiles_version: '2026-11-25' } }),
        estimateDescribe: async () => ({ described: { input: {}, assumptions: [], corrections: [] }, result: { limit: {}, assumptions: [], warnings: [] } }),
        addAllocation: async () => ({}),
        endAllocation: async () => ({}),
        endAllocationAtEnd: async () => ({}),
        setAttributes: async () => ({}),
        listApiTokens: async () => [],
        createApiToken: async () => ({}),
        deleteApiToken: async () => ({}),
        create: async () => ({}),
        update: async () => ({}),
        requestChange: async () => ({}),
        approve: async () => ({}),
        reject: async () => ({}),
        release: async () => ({}),
        move: async () => ({}),
        transferOwner: async () => ({}),
        promote: async () => ({}),
        deleteNode: async () => ({}),
    };
}
