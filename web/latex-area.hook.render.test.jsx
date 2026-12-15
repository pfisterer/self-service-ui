// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, waitFor } from '@testing-library/react';
import { renderView } from '/test/render-harness.jsx';

// useOverleafAccess tells "the catalogue is still on its way" (loading, no access) from "no LaTeX in the catalogue" (null).

let config;
vi.mock('/projects/api-nodes.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useNodesApi: () => ({ getConfig: () => config, listEligibleForMe: async () => ({ items: [] }) }) };
});
vi.mock('/projects/cloud-status.jsx', () => ({ useCloudStatus: () => ({ isRoot: true }) }));
vi.mock('/providers/auth.jsx', async (importOriginal) => ({ ...(await importOriginal()), useAuth: () => ({ user: { id: 'u' } }) }));
vi.mock('/features.js', async (importOriginal) => ({ ...(await importOriginal()), cloudProjectsEnabled: true }));

const { useOverleafAccess } = await import('/latex-area.jsx');

let seen;
function Probe() { seen = useOverleafAccess(); return null; }

afterEach(() => cleanup());

describe('useOverleafAccess', () => {
    it('reports loading while the config is pending, then null without LaTeX in the catalogue', async () => {
        let resolve;
        config = new Promise(r => { resolve = r; });
        renderView(<Probe />);
        expect(seen).toEqual({ loading: true, access: null, resources: [] });
        resolve({ resources: [], roles: [] });
        await waitFor(() => expect(seen).toBeNull());
    });
});
