// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderView } from '/test/render-harness.jsx';

// Does each groups view render at all, with data in it? Same question and reasoning as llm/views.render.test.jsx.

const ME = { actor: 'dekan@dhbw.de', admin: true, manages_any: true, may_act_as: true, relations: ['member', 'dozent'], kinds: ['hochschule', 'standort', 'fakultaet', 'studiendekanat', 'studiengang', 'kurs'], source_name: 'ZWR' };

vi.mock('/groups/use-groups-me.jsx', () => ({
    useGroupsMe: () => ({ query: { isPending: false, isError: false }, me: ME, visible: true, isAdmin: true, relations: ME.relations, kinds: ME.kinds, sourceName: 'ZWR' }),
}));
vi.mock('/groups/api-groups.jsx', async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, useGroupsApi: () => globalThis.__groupsApi };
});

const GROUP = { id: 'wwi23seb', token: 'group:wwi23seb', display_name: 'Kurs WWI23SEB', description: 'Wirtschaftsinformatik', source_name: 'ZWR', relations: ['dozent'] };
const DETAIL = {
    group: GROUP,
    may_delete: true,
    memberships: [
        { member: 'user:anna@dhbw.de', relation: 'dozent', created_at: '2026-10-01T10:00:00Z' },
        { member: 'group:wwi23seb-kurs', relation: 'member', expires_at: '2027-03-31T21:59:59Z', created_at: '2026-10-01T10:00:00Z' },
        { member: 'user:alt@dhbw.de', relation: 'member', expires_at: '2026-09-30T21:59:59Z', expired: true, created_at: '2026-04-01T10:00:00Z' },
        { member: 'pattern:*@student.dhbw-mannheim.de', relation: 'member', created_at: '2026-10-01T10:00:00Z' },
    ],
    managers: [{ token: 'user:dekan@dhbw.de', created_by: 'root@dhbw.de', created_at: '2026-10-01T10:00:00Z' }],
    viewers: [{ token: 'group:pruefungsamt#leitung', created_by: 'dekan@dhbw.de', created_at: '2026-10-02T10:00:00Z' }],
};
const HISTORY = [
    { id: 'h3', group_id: 'wwi23seb', at: '2026-10-03T10:00:00Z', actor: 'dekan@dhbw.de', action: 'relation_changed', member: 'user:ben@dhbw.de', relation: 'dozent', detail: 'member' },
    { id: 'h2', group_id: 'wwi23seb', at: '2026-10-02T10:00:00Z', actor: 'root@dhbw.de', on_behalf_of: 'dekan@dhbw.de', action: 'member_added', member: 'user:anna@dhbw.de', relation: 'dozent', expires_at: '2027-03-31T21:59:59Z' },
    { id: 'h1', group_id: 'wwi23seb', at: '2026-10-01T10:00:00Z', actor: 'system', action: 'group_adopted', detail: 'taken over from source "dhbw-mannheim"' },
];

const DUALIS_TOP = [
    { id: 'dualis-standort-mannheim', token: 'group:dualis-standort-mannheim', display_name: 'dualis-standort-mannheim', description: 'DHBW Mannheim · alle Kurse · Studierende aus Dualis (Rolle studierende)', source_name: 'dualis', editable: false, child_groups: 1 },
];
const DUALIS_INSIDE = [
    { id: 'dualis-mannheim-fakultaet-technik', token: 'group:dualis-mannheim-fakultaet-technik', display_name: 'dualis-mannheim-fakultaet-technik', description: 'Fakultät Technik · DHBW Mannheim · Studierende aus Dualis (Rolle studierende)', source_name: 'dualis', kind: 'fakultaet', editable: false, child_groups: 0 },
];
const DUALIS_DETAIL = {
    group: { ...DUALIS_INSIDE[0] },
    editable: false,
    may_delete: false,
    memberships: [{ member: 'group:dualis-orga-ma-t-mb', relation: 'studierende', created_at: '2026-11-04T10:00:00Z' }],
    // null as role providers before b2689b9 answered for a group nobody maintains; the detail page crashed on it.
    managers: null,
    // Admins set who may view the members of a sync source's group, nothing else of it.
    viewers: [{ token: 'user:sekretariat@dhbw.de', created_by: 'root@dhbw.de', created_at: '2026-11-05T10:00:00Z' }],
    viewers_editable: true,
};
const SOURCES = [
    { id: 'a0000000-0000-4000-8000-000000000001', name: 'ZWR', type: 'local', local: true, groups: 1, reserved_names: [] },
    { id: 'a0000000-0000-4000-8000-000000000002', name: 'dualis', type: 'csv', local: false, groups: 2, last_synced_at: '2026-11-04T13:30:00Z', last_sync_status: 'ok', reserved_names: ['dualis-*'] },
    { id: 'a0000000-0000-4000-8000-000000000003', name: 'keycloak', type: 'keycloak', local: false, groups: 0, last_synced_at: '2026-11-04T13:45:00Z', last_sync_status: 'error', schedule: '*/15 * * * *', reserved_names: ['standort-ma'] },
    { id: 'a0000000-0000-4000-8000-000000000004', name: 'alt', type: 'ldif', local: false, configured: false, groups: 0, dn_email_regexp: 'mail=([^,]+)', reserved_names: [] },
];
const SOURCE_LOG = [
    { id: 'l2', source_id: SOURCES[2].id, started_at: '2026-11-04T13:45:00Z', finished_at: '2026-11-04T13:45:03Z', tuples_added: 0, tuples_removed: 0, error_message: 'keycloak: 503 Service Unavailable' },
    { id: 'l1', source_id: SOURCES[2].id, started_at: '2026-11-04T13:30:00Z', finished_at: '2026-11-04T13:30:04Z', tuples_added: 3, tuples_removed: 1, notes: ['scope beispiel.de: 2 users'] },
];

const { GroupsList } = await import('/groups/list.jsx');
const { GroupDetail } = await import('/groups/detail.jsx');
const { GroupsBrowser } = await import('/groups/browser.jsx');

let consoleErrors = [];
let calls = [];
beforeEach(() => {
    calls = [];
    // The detail's tab lives in the address (?tab=…): every test starts on the first tab.
    window.history.replaceState(null, '', '/');
    const store = new Map();
    vi.stubGlobal('localStorage', { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), clear: () => store.clear() });
    globalThis.__groupsApi = {
        listGroups: async ({ source, parent, q, pathTo } = {}) => {
            calls.push({ source, parent, q, pathTo });
            if (pathTo) return { items: [...DUALIS_TOP, ...DUALIS_INSIDE], total: 2 };
            if (parent === 'dualis-standort-mannheim') return { items: DUALIS_INSIDE, total: 1 };
            if (source === 'dualis') return { items: DUALIS_TOP, total: 1 };
            if (q) return { items: DUALIS_INSIDE, total: 1 };
            return { items: [{ ...GROUP, editable: true, child_groups: 0 }], total: 1 };
        },
        listSources: async () => SOURCES,
        sourceLog: async (id) => { calls.push({ sourceLog: id }); return id === SOURCES[2].id ? SOURCE_LOG : []; },
        syncSource: async (id) => { calls.push({ syncSource: id }); return SOURCES[2]; },
        getGroup: async (id) => (id.startsWith('dualis-') ? DUALIS_DETAIL : { ...DETAIL, editable: true }),
        effectiveMembers: async () => ['user:anna@dhbw.de', 'user:ben@dhbw.de'],
        history: async () => HISTORY,
        searchPrincipals: async () => [],
        updateGroup: async (id, body) => { calls.push({ updateGroup: id, ...body }); return GROUP; },
    };
    consoleErrors = [];
    vi.spyOn(console, 'error').mockImplementation((...args) => { consoleErrors.push(args.join(' ')); });
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function expectNoRenderFailure() {
    const fatal = consoleErrors.filter(e => /Maximum update depth|is not defined|is not a function|Cannot read/.test(e));
    expect(fatal).toEqual([]);
}

describe('the groups views render', () => {
    it('the list shows the groups and offers a new one to admins', async () => {
        renderView(<GroupsList />);
        expect(await screen.findByText('wwi23seb')).toBeTruthy();
        expect(screen.getByText('Kurs WWI23SEB')).toBeTruthy();
        expect(screen.getAllByRole('button', { name: /Gruppe anlegen|Create Group/ }).length).toBe(1);
        expectNoRenderFailure();
    });

    it('a group shows its entries, the expired one marked', async () => {
        renderView(<GroupDetail params={{ id: 'wwi23seb' }} />);
        expect(await screen.findByText('anna@dhbw.de')).toBeTruthy();
        expect(screen.getByText(/abgelaufen am|expired on/)).toBeTruthy();
        expect(screen.getByText(/alle Adressen \*@student|all addresses \*@student/)).toBeTruthy();
        // The role is a choice in the row, one per entry.
        expect(screen.getAllByLabelText(/^(Rolle|Role)$/).length).toBeGreaterThanOrEqual(4);
        expectNoRenderFailure();
    });

    it('a tab has its own address: ?tab=viewers opens it, choosing another tab changes the address', async () => {
        window.history.replaceState(null, '', '/wwi23seb?tab=viewers');
        renderView(<GroupDetail params={{ id: 'wwi23seb' }} />);
        expect(await screen.findByText('pruefungsamt#leitung')).toBeTruthy();
        fireEvent.click(screen.getByRole('tab', { name: /Verwaltung|Managers/ }));
        await waitFor(() => expect(window.location.search).toBe('?tab=managers'));
        fireEvent.click(screen.getByRole('tab', { name: /Einträge|Entries/ }));
        await waitFor(() => expect(window.location.search).toBe(''));
    });

    it('a group shows everyone it counts, its managers and its history', async () => {
        renderView(<GroupDetail params={{ id: 'wwi23seb' }} />);
        await screen.findByText('anna@dhbw.de');
        fireEvent.click(screen.getByRole('tab', { name: /Mitglieder insgesamt|All Members/ }));
        expect(await screen.findByText('ben@dhbw.de')).toBeTruthy();
        fireEvent.click(screen.getByRole('tab', { name: /Verwaltung|Managers/ }));
        expect(await screen.findByText('dekan@dhbw.de')).toBeTruthy();
        fireEvent.click(screen.getByRole('tab', { name: /Mitglieder einsehen|View Members/ }));
        expect(await screen.findByText('pruefungsamt#leitung')).toBeTruthy();
        expect(screen.getAllByLabelText(/Einsicht in die Mitglieder geben an|Grant viewing the members to/).length).toBeGreaterThan(0);
        fireEvent.click(screen.getByRole('tab', { name: /Verlauf|History/ }));
        expect(await screen.findByText(/(im Auftrag von|on behalf of) dekan@dhbw.de/)).toBeTruthy();
        expect(screen.getByText(/dhbw-mannheim/)).toBeTruthy();
        expect(screen.getByText(/ben@dhbw.de: (Rolle von Mitglied auf|role changed from Member to)/)).toBeTruthy();
        expectNoRenderFailure();
    });

    // Somebody who may only look: the group read-only and marked so, its entries and members and who may see them, but no forms and no history; a group in it is a link.
    it('a group shared for viewing is read-only and has no history', async () => {
        globalThis.__groupsApi.getGroup = async () => ({ ...DETAIL, editable: false, view_only: true, may_delete: false });
        renderView(<GroupDetail params={{ id: 'wwi23seb' }} />);
        expect(await screen.findByText(/Nur zum Einsehen freigegeben|Shared for viewing only/)).toBeTruthy();
        expect(screen.getByRole('link', { name: /wwi23seb-kurs/ })).toBeTruthy();
        expect(screen.queryByRole('link', { name: /alt@dhbw.de/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /^(Bearbeiten|Edit)$/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /^(Hinzufügen|Add)$/ })).toBeNull();
        expect(screen.queryByRole('tab', { name: /Verlauf|History/ })).toBeNull();
        fireEvent.click(screen.getByRole('tab', { name: /Mitglieder insgesamt|All Members/ }));
        expect(await screen.findByText('ben@dhbw.de')).toBeTruthy();
        fireEvent.click(screen.getByRole('tab', { name: /Mitglieder einsehen|View Members/ }));
        expect(await screen.findByText('pruefungsamt#leitung')).toBeTruthy();
        expect(screen.queryByRole('button', { name: /^(Entfernen|Remove)$/ })).toBeNull();
        expectNoRenderFailure();
    });

    it('the list marks a group that may only be viewed', async () => {
        globalThis.__groupsApi.listGroups = async () => ({ items: [{ ...GROUP, editable: true, child_groups: 1 }, { ...DUALIS_INSIDE[0], editable: false }], total: 2 });
        renderView(<GroupsList />);
        expect(await screen.findByText('dualis-mannheim-fakultaet-technik')).toBeTruthy();
        expect(screen.getAllByText(/^(nur einsehen|view only)$/).length).toBe(1);
        expectNoRenderFailure();
    });

    // Admins browse every source: the tree loads a branch when it opens, a group of a sync source is shown read-only, and a search lists matches flat.
    it('the browser shows every source as a tree and a Dualis group read-only', async () => {
        renderView(<GroupsBrowser params={{}} />);
        expect((await screen.findAllByText('dualis')).length).toBe(2);
        expect(screen.getByText(/Letzter Import|Last Import/)).toBeTruthy();
        expect(calls.some(c => c.source === 'dualis')).toBe(false);

        fireEvent.click(screen.getAllByText('dualis')[0]);
        expect(await screen.findByText('dualis-standort-mannheim')).toBeTruthy();
        // The last arrow still closed is the Mannheim row's, below the opened source.
        fireEvent.click(screen.getAllByRole('button', { name: /Aufklappen|Expand/ }).at(-1));
        expect(await screen.findByText('dualis-mannheim-fakultaet-technik')).toBeTruthy();
        expect(screen.getByText('Fakultät Technik · DHBW Mannheim')).toBeTruthy();
        expectNoRenderFailure();
    });

    it('a group of a sync source has no forms and says where it is maintained', async () => {
        renderView(<GroupsBrowser params={{ id: 'dualis-mannheim-fakultaet-technik' }} />);
        expect(await screen.findByText(/(Quelle|source) dualis/)).toBeTruthy();
        expect(screen.queryByRole('button', { name: /^(Bearbeiten|Edit)$/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /^(Hinzufügen|Add)$/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /^(Entfernen|Remove)$/ })).toBeNull();
        expect(screen.getByText('dualis-orga-ma-t-mb')).toBeTruthy();
        expect(screen.getByText(/nur festlegen, wer ihre Mitglieder einsehen darf|only who may view its members can be set/)).toBeTruthy();
        expect(screen.queryByText(/Diese Gruppe ist leer|This group is empty/)).toBeNull();
        // The viewers are the one thing an admin edits there.
        fireEvent.click(screen.getByRole('tab', { name: /Mitglieder einsehen|View Members/ }));
        expect(await screen.findByText('sekretariat@dhbw.de')).toBeTruthy();
        expect(screen.getAllByLabelText(/Einsicht in die Mitglieder geben an|Grant viewing the members to/).length).toBeGreaterThan(0);
        expect(screen.getByRole('button', { name: /^(Entfernen|Remove)$/ })).toBeTruthy();
        fireEvent.click(screen.getByRole('tab', { name: /Verwaltung|Managers/ }));
        expect(screen.queryByRole('button', { name: /^(Hinzufügen|Add)$/ })).toBeNull();
        expectNoRenderFailure();
    });

    it('a group shows its kind, and an admin sets it when editing', async () => {
        renderView(<GroupDetail params={{ id: 'dualis-mannheim-fakultaet-technik' }} />);
        expect(await screen.findByText(/^(Fakultät|Faculty)$/)).toBeTruthy();
        cleanup();
        renderView(<GroupDetail params={{ id: 'wwi23seb' }} />);
        fireEvent.click(await screen.findByRole('button', { name: /^(Bearbeiten|Edit)$/ }));
        // The dialog's input; the entry rows below have role pickers of their own.
        const dialog = await screen.findByRole('dialog');
        const select = within(dialog).getByLabelText(/^(Art|Kind)$/, { selector: 'input' });
        fireEvent.click(select);
        const option = () => [...document.querySelectorAll('[role=option]')].find(o => /^(Studiengang|Study programme)$/.test(o.textContent));
        await waitFor(() => expect(option()).toBeTruthy());
        fireEvent.click(option());
        fireEvent.click(within(dialog).getByRole('button', { name: /^(Speichern|Save)$/ }));
        await waitFor(() => expect(calls.find(c => c.updateGroup)).toMatchObject({ updateGroup: 'wwi23seb', kind: 'studiengang' }));
        expectNoRenderFailure();
    });

    it('an empty group of a sync source that viewers keep says so', async () => {
        globalThis.__groupsApi.getGroup = async () => ({ ...DUALIS_DETAIL, memberships: [] });
        renderView(<GroupsBrowser params={{ id: 'dualis-mannheim-fakultaet-technik' }} />);
        expect(await screen.findByText(/Diese Gruppe ist leer|This group is empty/)).toBeTruthy();
        expectNoRenderFailure();
    });
    it('a search lists matches from every source', async () => {
        renderView(<GroupsBrowser params={{}} />);
        await screen.findAllByText('dualis');
        fireEvent.change(screen.getByLabelText(/Alle Quellen durchsuchen|Search all sources/), { target: { value: 'technik' } });
        expect(await screen.findByText('dualis-mannheim-fakultaet-technik')).toBeTruthy();
        expect(calls.some(c => c.q === 'technik')).toBe(true);
        expectNoRenderFailure();
    });

    // From a search hit to its place: the way down opens, the search goes, and the group is selected.
    it('shows a search hit in the tree, and the x clears the search', async () => {
        renderView(<GroupsBrowser params={{}} />);
        await screen.findAllByText('dualis');
        const input = screen.getByLabelText(/Alle Quellen durchsuchen|Search all sources/);
        fireEvent.change(input, { target: { value: 'technik' } });
        await screen.findByText('dualis-mannheim-fakultaet-technik');
        fireEvent.click(screen.getByRole('button', { name: /Im Baum zeigen|Show in tree/ }));
        await waitFor(() => expect(input.value).toBe(''));
        expect(calls.some(c => c.pathTo === 'dualis-mannheim-fakultaet-technik')).toBe(true);
        // The tree is open down to it: the source, then Mannheim, then the faculty.
        expect(await screen.findByText('dualis-standort-mannheim')).toBeTruthy();
        expect(await screen.findByText('dualis-mannheim-fakultaet-technik')).toBeTruthy();
        expect(calls.some(c => c.parent === 'dualis-standort-mannheim')).toBe(true);

        fireEvent.change(input, { target: { value: 'xyz' } });
        fireEvent.click(screen.getByRole('button', { name: /Suche zurücksetzen|Clear search/ }));
        await waitFor(() => expect(input.value).toBe(''));
        expectNoRenderFailure();
    });

    // The tree of the zones and budgets: expand-all opens every source and loads its groups level by level, the keyboard opens a source and moves into it.
    it('opens everything with the button beside the search, and works by keyboard', async () => {
        renderView(<GroupsBrowser params={{}} />);
        await screen.findAllByText('dualis');
        fireEvent.click(screen.getByRole('button', { name: /Alle aufklappen|Expand all/ }));
        expect(await screen.findByText('dualis-mannheim-fakultaet-technik')).toBeTruthy();
        expect(calls.some(c => c.parent === 'dualis-standort-mannheim')).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: /Alle zuklappen|Collapse all/ }));
        await waitFor(() => expect(screen.queryByText('dualis-standort-mannheim')).toBeNull());
        const zwr = screen.getAllByRole('treeitem')[0];
        zwr.focus();
        fireEvent.keyDown(zwr, { key: 'ArrowRight', code: 'ArrowRight' });
        expect(await screen.findByText('wwi23seb')).toBeTruthy();
        fireEvent.keyDown(zwr, { key: 'ArrowDown', code: 'ArrowDown' });
        expect(document.activeElement.querySelector('p').textContent).toBe('wwi23seb');
        expectNoRenderFailure();
    });

    // Admins see the sources beside the tree: each with its status, a source's details and sync log in a dialog, and a sync of the keycloak source; nothing changes a source here.
    it('lists the sources with their status and opens one with its log and actions', async () => {
        renderView(<GroupsBrowser params={{}} />);
        expect(await screen.findByText(/^(fehlgeschlagen|failed)$/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /(Quelle keycloak anzeigen|Show source keycloak)/ }));
        expect(await screen.findByText('keycloak: 503 Service Unavailable')).toBeTruthy();
        expect(screen.getByText('scope beispiel.de: 2 users')).toBeTruthy();
        expect(screen.getByText('*/15 * * * *')).toBeTruthy();
        expect(screen.queryByRole('button', { name: /^(Bearbeiten|Edit)$/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /^(Löschen|Delete)$/ })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: /Jetzt synchronisieren|Sync Now/ }));
        await waitFor(() => expect(calls.some(c => c.syncSource === SOURCES[2].id)).toBe(true));
        expectNoRenderFailure();
    });

    // A CSV source is shown with its upload route and nothing to change: the deployment defines it; a source the deployment no longer names is marked.
    it('shows a CSV source read-only, and marks a source the deployment no longer configures', async () => {
        renderView(<GroupsBrowser params={{}} />);
        expect(await screen.findByText(/^(nicht konfiguriert|not configured)$/)).toBeTruthy();
        expect(screen.queryByRole('button', { name: /Quelle anlegen|Create Source/ })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: /(Quelle dualis anzeigen|Show source dualis)/ }));
        expect(await screen.findByText(/sync\/sources\/a0000000-0000-4000-8000-000000000002\/upload/)).toBeTruthy();
        expect(screen.getByText('dualis-*')).toBeTruthy();
        expect(screen.queryByRole('button', { name: /Jetzt synchronisieren|Sync Now/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /^(Bearbeiten|Edit)$/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /^(Löschen|Delete)$/ })).toBeNull();
        expect(screen.queryByText(/ADOPT_SOURCES/)).toBeNull();
        expectNoRenderFailure();
    });

    it('says what an unconfigured source keeps and how it is retired', async () => {
        renderView(<GroupsBrowser params={{}} />);
        fireEvent.click(await screen.findByRole('button', { name: /(Quelle alt anzeigen|Show source alt)/ }));
        expect(await screen.findByText(/ADOPT_SOURCES/)).toBeTruthy();
        expect(screen.getByText('mail=([^,]+)')).toBeTruthy();
        expectNoRenderFailure();
    });
});
