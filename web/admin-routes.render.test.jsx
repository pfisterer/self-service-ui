// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { renderView } from '/test/render-harness.jsx';
import i18n from '/i18n/index.js';

// The administration of the AI service and of the DNS zones has one address, under "Verwaltung" (/admin/workspaces/gpus, /admin/llm/fleet, /admin/llm/models, /admin/dns/administration); the services' own sections no longer serve a copy of it without the menu (/workspaces/gpus, /llm/fleet, /llm/models, /dyndns/administration). The pages themselves are stand-ins: what is tested is where they are mounted.

vi.mock('/features.js', async (importOriginal) => ({ ...(await importOriginal()), llmEnabled: true, dnsZonesEnabled: true }));
vi.mock('/providers/dyndns-config.jsx', async (importOriginal) => ({ ...(await importOriginal()), useDynDnsConfig: () => ({ config: {}, error: null }) }));
vi.mock('/dyndns/policy.jsx', async () => {
    const { useParams } = await import('wouter');
    return { DnsPolicy: () => <p>DNS administration page {useParams().tab ?? ''}</p> };
});
globalThis.__llmRole = 'admin';
vi.mock('/llm/use-llm-me.jsx', () => ({
    useLlmMe: () => {
        const admin = globalThis.__llmRole === 'admin';
        const fleet = admin || globalThis.__llmRole === 'fleet-admin';
        return { query: { isPending: false, isError: false }, me: { role: globalThis.__llmRole, llm_mtokens: 10, workspace_projects: [] }, hasAccess: true, isFleetAdmin: fleet, isAdmin: admin };
    },
}));
vi.mock('/gpu/fleet.jsx', () => ({ GpuFleet: () => <p>GPU fleet page</p> }));
vi.mock('/llm/models.jsx', () => ({ LlmModels: () => <p>LLM models page</p> }));
vi.mock('/llm/fleet.jsx', async () => {
    const { useParams } = await import('wouter');
    return { LlmFleet: () => <p>LLM fleet page {useParams().page ?? ''}</p> };
});
vi.mock('/llm/overview.jsx', () => ({ LlmOverview: () => <p>LLM overview page</p> }));
vi.mock('/gpu/servers.jsx', () => ({ GpuServers: () => <p>GPU servers page</p> }));
vi.mock('/gpu/maintenance.jsx', () => ({ MaintenanceNotice: () => null }));

const { AppRoutes } = await import('/app-routes.jsx');

function renderAt(path) {
    const memory = memoryLocation({ path, record: true });
    const view = renderView(<Router hook={memory.hook}><AppRoutes /></Router>);
    return { ...view, memory };
}

afterEach(() => { cleanup(); globalThis.__llmRole = 'admin'; });

describe('the AI service administration under Verwaltung', () => {
    it('shows /admin/llm/models to an admin', async () => {
        renderAt('/admin/llm/models');
        expect(await screen.findByText('LLM models page')).toBeTruthy();
    });

    it('shows /admin/llm/fleet/<page> to a fleet admin, the fleet\'s sub-page from the URL', async () => {
        globalThis.__llmRole = 'fleet-admin';
        renderAt('/admin/llm/fleet/machines');
        expect(await screen.findByText('LLM fleet page machines')).toBeTruthy();
    });

    it('does not show /admin/llm/models to a fleet admin', async () => {
        globalThis.__llmRole = 'fleet-admin';
        renderAt('/admin/llm/models');
        expect(await screen.findByText(i18n.t('llm.noAccess.page'))).toBeTruthy();
        expect(screen.queryByText('LLM models page')).toBeNull();
    });

    it('shows /admin/workspaces/gpus to an admin', async () => {
        renderAt('/admin/workspaces/gpus');
        expect(await screen.findByText('GPU fleet page')).toBeTruthy();
    });

    it('no longer serves /llm/models, /llm/fleet and /workspaces/gpus', async () => {
        renderAt('/llm/models');
        expect(await screen.findByText(i18n.t('llm.noAccess.page'))).toBeTruthy();
        expect(screen.queryByText('LLM models page')).toBeNull();
        cleanup();
        renderAt('/llm/fleet');
        expect(await screen.findByText(i18n.t('llm.noAccess.page'))).toBeTruthy();
        expect(screen.queryByText(/LLM fleet page/)).toBeNull();
        cleanup();
        renderAt('/workspaces/gpus');
        expect(await screen.findByText(i18n.t('gpu.noAccess.page'))).toBeTruthy();
        expect(screen.queryByText('GPU fleet page')).toBeNull();
    });

    it('serves no other page of the services below /admin', async () => {
        renderAt('/admin/llm/overview');
        expect(await screen.findByText(i18n.t('llm.noAccess.page'))).toBeTruthy();
        expect(screen.queryByText('LLM overview page')).toBeNull();
        cleanup();
        renderAt('/admin/workspaces/servers');
        expect(await screen.findByText(i18n.t('gpu.noAccess.page'))).toBeTruthy();
        expect(screen.queryByText('GPU servers page')).toBeNull();
    });

    it('shows /admin/dns/administration, its tab from the URL', async () => {
        renderAt('/admin/dns/administration/delegations');
        expect(await screen.findByText('DNS administration page delegations')).toBeTruthy();
    });

    it('no longer serves /dyndns/administration: the zones section says the page does not exist', async () => {
        renderAt('/dyndns/administration');
        expect(await screen.findByText(i18n.t('app.notFound'))).toBeTruthy();
        expect(screen.queryByText(/DNS administration page/)).toBeNull();
    });
});
