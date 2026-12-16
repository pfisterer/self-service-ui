import { describe, expect, it } from 'vitest';
import * as mod from './nav-sections.js';
import { navSections } from './nav-sections.js';

const t = (key) => key;
const ids = (sections) => sections.map(s => s.id);
const items = (sections, id) => sections.find(s => s.id === id)?.items.map(i => i.href) ?? [];

const STUDENT = { cloudProjects: true, dnsZones: true, workspaces: 'member', llmArea: 'member', llm: {} };
const STAFF = { ...STUDENT, hasBudgets: true, groupsVisible: true };
const ADMIN = { ...STAFF, isRoot: true, llm: { isAdmin: true, isFleetAdmin: true } };

describe('navSections', () => {
    it('orders by service, at most six, without Start', () => {
        const all = { ...ADMIN, latex: true };
        expect(ids(navSections(t, all))).toEqual(['cloud', 'workspaces', 'llm', 'latex', 'dyndns', 'admin']);
        expect(navSections(t, all).length).toBeLessThanOrEqual(6);
        expect(ids(navSections(t, all))).not.toContain('home');
    });

    it('starts every service with Projekte', () => {
        const s = navSections(t, STUDENT);
        expect(items(s, 'cloud')).toEqual(['/cloud/projects', '/cloud/resources']);
        expect(items(s, 'workspaces')).toEqual(['/workspaces/projects', '/workspaces/resources', '/workspaces/servers', '/workspaces/jobs', '/workspaces/usage']);
        expect(items(s, 'llm')).toEqual(['/llm/projects', '/llm/resources', '/llm/overview', '/llm/available', '/llm/keys', '/llm/usage']);
    });

    it('has Objektspeicher in Cloud only with objectStorage', () => {
        expect(items(navSections(t, STUDENT), 'cloud')).not.toContain('/cloud/storage');
        expect(items(navSections(t, { ...STUDENT, objectStorage: true }), 'cloud')).toEqual(['/cloud/projects', '/cloud/resources', '/cloud/storage']);
    });

    it('has only Projekte and Ressourcen on an offer', () => {
        const s = navSections(t, { ...STUDENT, workspaces: 'offer', llmArea: 'offer' });
        expect(items(s, 'workspaces')).toEqual(['/workspaces/projects', '/workspaces/resources']);
        expect(items(s, 'llm')).toEqual(['/llm/projects', '/llm/resources']);
    });

    it('has LaTeX only with access', () => {
        expect(ids(navSections(t, STUDENT))).not.toContain('latex');
        expect(items(navSections(t, { ...STUDENT, latex: true }), 'latex')).toEqual(['/latex/access']);
    });

    it('lists no service twice', () => {
        const hrefs = navSections(t, { ...ADMIN, latex: true }).flatMap(s => s.items.map(i => i.href));
        expect(hrefs.filter(h => h.endsWith('/projects')).length).toBe(3);
        expect(hrefs.filter(h => h.endsWith('/resources')).length).toBe(3);
        expect(hrefs.some(h => h.startsWith('/projects/'))).toBe(false);
    });

    it('gives budget managers Verwaltung with budgets and groups only', () => {
        const s = navSections(t, STAFF);
        expect(ids(s)).toEqual(['cloud', 'workspaces', 'llm', 'dyndns', 'admin']);
        expect(items(s, 'admin')).toEqual(['/admin/budgets', '/admin/groups']);
    });

    it('adds the fleets, the models and the root admin for admins', () => {
        expect(items(navSections(t, ADMIN), 'admin')).toEqual(['/admin/budgets', '/admin/groups', '/admin/workspaces/gpus', '/admin/llm/fleet', '/admin/llm/models', '/admin/budgets/admin']);
    });

    it('offers someone who may request sub-budgets the budgets too', () => {
        expect(items(navSections(t, { ...STUDENT, canRequestBudgets: true }), 'admin')).toEqual(['/admin/budgets']);
    });

    it('has the TLS certificates beside the zones, the administration only with a rule', () => {
        expect(items(navSections(t, STUDENT), 'dyndns')).toEqual(['/dyndns/zones', '/dyndns/tls']);
        // The zones' administration is under "Verwaltung", not next to the zones.
        expect(items(navSections(t, { ...STUDENT, hasPolicy: true }), 'dyndns')).toEqual(['/dyndns/zones', '/dyndns/tls']);
        expect(items(navSections(t, { ...STUDENT, hasPolicy: true }), 'admin')).toContain('/admin/dns/administration');
    });

    it('goes to the first item and marks waiting decisions on Verwaltung', () => {
        const s = navSections(t, { ...STAFF, pending: 2 });
        const admin = s.find(x => x.id === 'admin');
        expect(admin.href).toBe('/admin/budgets');
        expect(admin.dot).toBe(true);
    });
});

// The old addresses from before the menu by services are gone for good: nothing sends them on any more.
describe('no redirects of old addresses', () => {
    it('exports no legacyRedirect', () => {
        expect(mod.legacyRedirect).toBeUndefined();
    });
});
