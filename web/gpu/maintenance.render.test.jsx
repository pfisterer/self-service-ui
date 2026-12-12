// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderView } from '/test/render-harness.jsx';

// The maintenance: a notice while it holds (nothing otherwise), and the admins' switch on and off.
vi.mock('/gpu/api-gpu.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useGpuApi: () => globalThis.__gpuApi };
});

const { MaintenanceAdmin, MaintenanceNotice } = await import('/gpu/maintenance.jsx');

const ON = { active: true, on: true, until: '2026-12-12T17:00:00Z', message: 'Update von JupyterHub.', since: '2026-12-12T16:00:00Z', by: 'admin@example.org' };

let state;
beforeEach(() => {
    state = { active: false, on: false };
    globalThis.__gpuApi = {
        maintenance: vi.fn(async () => state),
        maintenanceOn: vi.fn(async (body) => { state = { ...ON, message: body.message }; return state; }),
        maintenanceOff: vi.fn(async () => { state = { active: false, on: false }; return state; }),
    };
});
afterEach(() => {
    cleanup();
    delete globalThis.__gpuApi;
});

describe('maintenance', () => {
    it('shows no notice without maintenance', async () => {
        renderView(<MaintenanceNotice />);
        await waitFor(() => expect(globalThis.__gpuApi.maintenance).toHaveBeenCalled());
        expect(screen.queryByTestId('maintenance-notice')).toBeNull();
    });

    it('shows the notice with its end and note', async () => {
        state = ON;
        renderView(<MaintenanceNotice />);
        const notice = await screen.findByTestId('maintenance-notice');
        expect(notice.textContent).toMatch(/Update von JupyterHub\./);
        expect(notice.textContent).toMatch(/(bis|until)/);
    });

    it('lets admins switch it on with a note and off again', async () => {
        renderView(<MaintenanceAdmin />);
        const input = await screen.findByLabelText(/^(Hinweis \(optional\)|Note \(optional\))$/);
        fireEvent.change(input, { target: { value: 'Update.' } });
        fireEvent.click(screen.getByRole('button', { name: /^(Wartung einschalten|Switch On Maintenance)$/ }));
        await waitFor(() => expect(globalThis.__gpuApi.maintenanceOn).toHaveBeenCalledWith({ minutes: 60, message: 'Update.' }));
        fireEvent.click(await screen.findByRole('button', { name: /^(Wartung beenden|End Maintenance)$/ }));
        await waitFor(() => expect(globalThis.__gpuApi.maintenanceOff).toHaveBeenCalled());
        await screen.findByRole('button', { name: /^(Wartung einschalten|Switch On Maintenance)$/ });
    });
});
