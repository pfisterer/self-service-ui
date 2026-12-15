// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup } from '@testing-library/react';
import { Route, Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { renderView } from '/test/render-harness.jsx';

// Which page /cloud and /projects choose right after a page load: nothing waits for the cloud status, and /projects with no query (or an address below it without one) goes to the start page, where all projects are.

vi.mock('/projects/api-nodes.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useNodesApi: () => ({ getConfig: async () => ({ resources: [], roles: [] }), listMine: async () => ({ items: [] }) }) };
});
// Right after a page load: the cloud status has not answered yet, and nothing waits for it.
vi.mock('/projects/cloud-status.jsx', () => ({
    useCloudStatus: () => ({ isRoot: false, pending: 0, hasBudgets: false, canRequestBudgets: false, offered: [], ready: false, refresh: () => {} }),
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

const { ProjectsStart, CloudSection } = await import('/projects/projects.jsx');

function renderAt(path) {
    const memory = memoryLocation({ path, record: true });
    const view = renderView(<Router hook={memory.hook}><Route path="/projects" nest><ProjectsStart /></Route></Router>);
    return { ...view, memory };
}

afterEach(() => cleanup());

describe('CloudSection on a reload', () => {
    it('shows the list on /cloud/projects at once', async () => {
        const memory = memoryLocation({ path: '/cloud/projects', record: true });
        const { findByTestId } = renderView(<Router hook={memory.hook}><Route path="/cloud" nest><CloudSection /></Route></Router>);
        expect((await findByTestId('projects')).textContent).toBe('cloud');
        expect(memory.history).toEqual(['/cloud/projects']);
    });
});

describe('ProjectsStart on a reload', () => {
    it('/projects without a query goes to the start page', async () => {
        const { memory } = renderAt('/projects');
        await act(async () => {});
        expect(memory.history.at(-1)).toBe('/');
    });

    it('/projects/start stays the quick start', async () => {
        const { memory, findByTestId } = renderAt('/projects/start');
        await findByTestId('start');
        expect(memory.history).toEqual(['/projects/start']);
    });

    it('an address below /projects is not found, it is not forwarded', async () => {
        const { memory, findByText } = renderAt('/projects/cloud');
        await findByText(/404/);
        expect(memory.history).toEqual(['/projects/cloud']);
    });
});
