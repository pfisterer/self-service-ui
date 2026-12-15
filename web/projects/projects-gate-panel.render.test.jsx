// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createContext, useContext, useState } from 'react';
import { act, cleanup, screen, within } from '@testing-library/react';
import { Route, Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { fakeNodesApi, renderView } from '/test/render-harness.jsx';

// A deep link with ?project= on a project page of a service, before the gate is known: the list must not mount classic and flip to the new layout on the same instance (its side panel is decided once, on mount), so it waits and the panel of the linked project opens.

vi.mock('/features.js', async (importOriginal) => ({ ...(await importOriginal()), cloudProjectsEnabled: true }));
vi.mock('/projects/api-nodes.jsx', async (importOriginal) => ({ ...(await importOriginal()), useNodesApi: () => globalThis.__nodesApi }));
vi.mock('/projects/cloud-status.jsx', () => ({
    useCloudStatus: () => useContext(globalThis.__StatusContext),
    CloudStatusProvider: ({ children }) => children,
}));
vi.mock('/projects/token-labels.jsx', () => ({
    useTokenLabels: () => ({ labelFor: (t) => t, loading: false }),
    tokenDisplay: (t) => t,
    tokenEmail: (t) => String(t).replace(/^user:/, ''),
    TokenLabelProvider: ({ children }) => children,
}));
vi.mock('/projects/component-assistant.jsx', () => ({ AssistantPanel: () => null }));
vi.mock('/gpu/api-gpu.jsx', async (importOriginal) => ({ ...(await importOriginal()), useGpuApi: () => ({ listProjects: async () => [], listServers: async () => [] }) }));

const { CloudSection } = await import('/projects/projects.jsx');

const status = (s) => ({ isRoot: false, pending: 0, hasBudgets: false, canRequestBudgets: false, offered: [], refresh: () => {}, ...s });
globalThis.__StatusContext = createContext(null);
let setStatus;
function StatusHost({ children }) {
    const [value, set] = useState(status({ uiV2: false, ready: false }));
    setStatus = (s) => act(() => set(status(s)));
    return <globalThis.__StatusContext.Provider value={value}>{children}</globalThis.__StatusContext.Provider>;
}

afterEach(() => { cleanup(); delete globalThis.__nodesApi; });

describe('/cloud/projects?project= before the gate is known', () => {
    it('opens the side panel of the linked project once the gate answers uiV2', async () => {
        globalThis.__nodesApi = fakeNodesApi();
        const memory = memoryLocation({ path: '/cloud/projects?project=p_1', record: true });
        renderView(<StatusHost><Router hook={memory.hook}><Route path="/cloud" nest><CloudSection /></Route></Router></StatusHost>);
        await act(async () => {});
        expect(screen.queryByRole('dialog')).toBeNull();

        setStatus({ uiV2: true, ready: true });
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getAllByText('Mein Projekt').length).toBeGreaterThan(0);
    });
});
