// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { renderView } from '/test/render-harness.jsx';
import i18n from '/i18n/index.js';

// The project dialog on a project's consumption, also for a project without OpenStack.

vi.mock('/projects/api-nodes.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useNodesApi: () => globalThis.__testApi };
});
const { NodeInspectModal, TAB_USAGE } = await import('/projects/modal-inspect.jsx');

const RESOURCES = [
    { id: 'cores', name: 'Cores', area: 'cloud' },
    { id: 'gpu-hours-small', name: 'General · small: GPU hours', unit: 'GPU h', kind: 'window', window: '30d', area: 'workspaces' },
    { id: 'gpu-hours-large', name: 'General · large: GPU hours', unit: 'GPU h', kind: 'window', window: '30d', area: 'workspaces' },
    { id: 'ws-vcpu-hours', name: 'Workspace CPU', unit: 'vCPU h', kind: 'window', window: '30d', area: 'workspaces' },
    { id: 'ws-ram-gb-hours', name: 'Workspace RAM', unit: 'GB h', kind: 'window', window: '30d', area: 'workspaces' },
    { id: 'ws-storage-gb', name: 'Workspace storage', unit: 'GB', area: 'workspaces' },
];
const BUDGET = { id: 'b', kind: 'budget', name: 'Budget', limit: { cores: 100, 'gpu-hours-small': 100, 'gpu-hours-large': 100, 'ws-vcpu-hours': 1000, 'ws-ram-gb-hours': 4000, 'ws-storage-gb': 100 } };
// The table lists the budget's allocations (allocation_leaves), each with its whole project: what is used is the project's.
const allocation = (id, project, limit) => ({ id, kind: 'allocation', status: 'approved', name: project.name, parent_id: 'b', project_id: project.id, limit, project });
const P1 = { id: 'p1', kind: 'project', status: 'approved', name: 'Bildanalyse', parent_id: null, limit: { 'gpu-hours-small': 50, 'gpu-hours-large': 20, 'ws-vcpu-hours': 100, 'ws-ram-gb-hours': 400, 'ws-storage-gb': 20 },
    bindings: { aiaas: { in_use: { 'gpu-hours-small': 12, 'gpu-hours-large': 3, 'ws-vcpu-hours': 40, 'ws-ram-gb-hours': 160, 'ws-storage-gb': 7 } } } };
const P2 = { id: 'p2', kind: 'project', status: 'approved', name: 'Noch leer', parent_id: null, limit: { 'gpu-hours-small': 10 } };
const PROJECTS = [allocation('a1', P1, P1.limit), allocation('a2', P2, P2.limit)];

let calls;
beforeEach(() => {
    calls = [];
    globalThis.__testApi = {
        listChildren: async (id, opts) => { calls.push(opts); return { items: PROJECTS, total: PROJECTS.length }; },
    };
    const store = new Map();
    vi.stubGlobal('localStorage', { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), clear: () => store.clear() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('the project dialog', () => {
    it('the project dialog opens on its consumption, also for a project without OpenStack', async () => {
        renderView(<NodeInspectModal opened node={P1} resources={RESOURCES} initialTab={TAB_USAGE} onClose={() => {}} />, { config: { resources: RESOURCES } });
        expect(await screen.findByText(i18n.t('projects.consumption.now'))).toBeTruthy();
        expect(screen.queryByText(i18n.t('projects.consumption.history'))).toBeNull();
    });
});
