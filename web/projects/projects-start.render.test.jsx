// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createContext, useContext, useState } from 'react';
import { act, cleanup } from '@testing-library/react';
import { Route, Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { renderView } from '/test/render-harness.jsx';

// A reload on a project page of the new layout (/projects/cloud, /projects/all, …): until the cloud status has answered, uiV2 is false because nothing has been asked yet, not because the gate is off. ProjectsStart must not take that for the classic layout, whose catch-all (ProjectLink without a query) sends the page to the start page and so loses the address for good.

vi.mock('/projects/api-nodes.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useNodesApi: () => ({ getConfig: async () => ({ resources: [], roles: [] }), listMine: async () => ({ items: [] }) }) };
});
vi.mock('/projects/cloud-status.jsx', () => ({
    useCloudStatus: () => useContext(globalThis.__StatusContext),
    CloudStatusProvider: ({ children }) => children,
}));
vi.mock('/projects/token-labels.jsx', () => ({
    TokenLabelProvider: ({ children }) => children,
}));
vi.mock('/projects/component-assistant.jsx', () => ({ AssistantPanel: () => null }));
// The pages themselves are not the question here, only which one is chosen.
vi.mock('/projects/view-my-projects.jsx', () => ({ MyProjectsView: ({ area }) => <div data-testid="projects">{area}</div> }));
vi.mock('/projects/view-offers.jsx', () => ({ OffersView: () => <div data-testid="offers" /> }));
vi.mock('/projects/view-start.jsx', () => ({ StartView: () => <div data-testid="start" /> }));

const { ProjectsStart } = await import('/projects/projects.jsx');

const status = (s) => ({ isRoot: false, pending: 0, hasBudgets: false, canRequestBudgets: false, offered: [], refresh: () => {}, ...s });

// The status as the provider hands it down, changeable from the test the way the answer of the API changes it.
globalThis.__StatusContext = createContext(null);
let setStatus;
function StatusHost({ children }) {
    const [value, set] = useState(status({ uiV2: false, ready: false }));
    setStatus = (s) => act(() => set(status(s)));
    return <globalThis.__StatusContext.Provider value={value}>{children}</globalThis.__StatusContext.Provider>;
}

function renderAt(path) {
    const memory = memoryLocation({ path, record: true });
    const view = renderView(<StatusHost><Router hook={memory.hook}><Route path="/projects" nest><ProjectsStart /></Route></Router></StatusHost>);
    return { ...view, memory };
}

afterEach(() => cleanup());

describe('ProjectsStart on a reload', () => {
    it('stays on the project page while the gate is not known, and shows it once it is on', async () => {
        const { memory, findByTestId } = renderAt('/projects/cloud');
        await act(async () => {});
        expect(memory.history).toEqual(['/projects/cloud']);

        setStatus({ uiV2: true, ready: true });
        expect((await findByTestId('projects')).textContent).toBe('cloud');
        expect(memory.history).toEqual(['/projects/cloud']);
    });

    it('goes to the start page once the gate is known to be off (the classic layout has no such address)', async () => {
        const { memory } = renderAt('/projects/cloud');
        await act(async () => {});
        setStatus({ uiV2: false, ready: true });
        await act(async () => {});
        expect(memory.history.at(-1)).toBe('/');
    });

    it('keeps /projects/start of the classic layout without waiting for the gate', async () => {
        const { findByTestId, memory } = renderAt('/projects/start');
        await findByTestId('start');
        expect(memory.history).toEqual(['/projects/start']);
    });
});
