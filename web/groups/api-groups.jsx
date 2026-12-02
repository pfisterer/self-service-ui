import { useMemo } from 'react';
import { apiError, apiErrorMessage } from '/helper/api-error.js';
import { useClient } from '/providers/client.jsx';
// Named imports, as in llm/api-llm.jsx: an operation missing from the client fails the build, not the browser.
import {
    manageAddManager, manageAddMember, manageAddViewer, manageChangeRelation, manageCreateGroup, manageDeleteGroup, manageEffectiveMembers,
    manageGetGroup, manageGetMe, manageHistory, manageListGroups, manageListSources, manageRemoveManager, manageRemoveMember, manageRemoveViewer,
    manageSearchPrincipals, manageUpdateGroup,
} from '@dhbw-cloud/role-provider-client';

// useGroupsApi is the one place that knows the transport of the groups section: the role provider's /v1/manage, reached through the UI's own proxy. Every call returns clean data or throws an Error carrying the server's message and status.
function unwrap(res) {
    if (apiErrorMessage(res)) throw apiError(res);
    return res?.data;
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

// The source operations of role-provider 0.14.0 and later (/v1/manage/sources/…; since 0.15.0 read-only plus the keycloak sync, the sources come from the deployment). Its TypeScript client is not on npm yet, so they go through the same configured client by path, exactly the way the generated functions (manageGetSource, manageSyncSource, …) call it; once @dhbw-cloud/role-provider-client is published with them they become named imports like the rest.
const byPath = (method, url) => (options) => options.client[method]({ url, ...options });
const manageGetSource = byPath('get', '/v1/manage/sources/{id}');
const manageSyncSource = byPath('post', '/v1/manage/sources/{id}/sync');
const manageSourceLog = byPath('get', '/v1/manage/sources/{id}/log');

export function useGroupsApi() {
    const client = useClient('groups');

    return useMemo(() => {
        const call = async (op, opts = {}) => unwrap(await op({ client, ...opts }));
        return {
            getMe: () => call(manageGetMe),
            // One page { items, total }. For admins: { pathTo } is the way from the top of a group's source down to it, { parent } lists the groups in a group, { q, source? } searches, { source } is the top of a source's tree; everybody else gets the groups they maintain or may look at (as viewers, and every group nested in one of those, read-only), narrowed by q.
            listGroups: ({ q, source, parent, pathTo, limit } = {}) => call(manageListGroups, {
                query: Object.fromEntries(Object.entries({ q, source, parent, path_to: pathTo, limit }).filter(([, v]) => v)),
            }),
            // Admins only: every source with its number of groups, last sync, type and reserved names, the local one first.
            listSources: () => call(manageListSources),
            // Admins only, as the rest of the sources: one source, a sync now (keycloak only) and its sync log, newest first. Sources and their upload tokens are set in the deployment, not here.
            getSource: (id) => call(manageGetSource, { path: { id } }),
            syncSource: (id) => call(manageSyncSource, { path: { id } }),
            sourceLog: (id, limit = 20) => call(manageSourceLog, { path: { id }, query: { limit } }),
            // kind: one of me.kinds, '' for none; undefined leaves it out (role providers before 0.16.0 know no kind).
            createGroup: ({ id, displayName, description, kind, managers }) =>
                call(manageCreateGroup, { body: { id, display_name: displayName, description, managers, ...(kind ? { kind } : {}) }, headers: JSON_HEADERS }),
            getGroup: (group) => call(manageGetGroup, { path: { group } }),
            // kind undefined leaves the group's kind as it is ('' clears it); only admins may change it.
            updateGroup: (group, { displayName, description, kind }) =>
                call(manageUpdateGroup, { path: { group }, body: { display_name: displayName, description, ...(kind !== undefined ? { kind } : {}) }, headers: JSON_HEADERS }),
            deleteGroup: (group) => call(manageDeleteGroup, { path: { group } }),
            // expiresAt: a Date or null for an entry that does not expire.
            addMember: (group, { member, relation, expiresAt }) =>
                call(manageAddMember, {
                    path: { group },
                    body: { member, relation: relation === 'member' ? '' : relation, ...(expiresAt ? { expires_at: expiresAt.toISOString() } : {}) },
                    headers: JSON_HEADERS,
                }),
            removeMember: (group, { member, relation }) => call(manageRemoveMember, { path: { group }, query: { member, relation } }),
            // One step on the server: the entry never holds both roles or neither, and its end date stays.
            changeRelation: (group, { member, relation, newRelation }) =>
                call(manageChangeRelation, { path: { group }, body: { member, relation, new_relation: newRelation }, headers: JSON_HEADERS }),
            effectiveMembers: (group) => call(manageEffectiveMembers, { path: { group } }),
            addManager: (group, manager) => call(manageAddManager, { path: { group }, body: { manager }, headers: JSON_HEADERS }),
            removeManager: (group, manager) => call(manageRemoveManager, { path: { group }, query: { manager } }),
            // Viewers may look at the members of the group and of every group nested in it, nothing more; whoever may change the managers may change them.
            addViewer: (group, viewer) => call(manageAddViewer, { path: { group }, body: { viewer }, headers: JSON_HEADERS }),
            removeViewer: (group, viewer) => call(manageRemoveViewer, { path: { group }, query: { viewer } }),
            history: (group) => call(manageHistory, { path: { group } }),
            // In the shape PrincipalTokenAutocomplete expects: groups with their labels (the source in the description, so "wwi23seb" and its origin read together), then addresses.
            searchPrincipals: async (q, limit) => {
                const res = await call(manageSearchPrincipals, { query: { q, limit } });
                return [
                    ...(res?.groups ?? []).map(g => ({
                        token: g.token,
                        label: g.display_name && g.display_name !== g.id ? g.display_name : '',
                        description: [g.description, g.source_name && `(${g.source_name})`].filter(Boolean).join(' '),
                    })),
                    ...(res?.users ?? []).map(email => ({ token: `user:${email}` })),
                ];
            },
        };
    }, [client]);
}
