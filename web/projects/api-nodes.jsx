import { useMemo } from 'react';
import { apiError, apiErrorMessage } from '/helper/api-error.js';
import { useClient } from '../providers/client.jsx';
import { cloudProjectsEnabled } from '/features.js';
// Named imports, not `sdk.<op>`: a property access on a namespace is still
// only wrong at runtime, while a missing named export fails the build — which
// is the whole point of depending on the client by version (see d6).
import {
    addCatalogEntry, approveNode, createNode, createToken, deleteNode,
    deleteToken, getActAs, getAdminReconcileStatus, getCatalogEntry, getConfig, getNode, getNodeUsage, getUsageReport,
    listCatalog, listEligibleBudgets, listEligibleBudgetsForOwner, listMyBudgets,
    listMyNodes, listNodeChildren, listNodesToManage, listTokens, promoteNode,
    rejectNode, releaseNode, removeCatalogEntry, reparentNode, restoreCatalogEntry, requestNodeChange, requestNodeDeletion, searchNodes,
    removeNodeExternalGroup, searchPrincipals, setNodeAttributes, transferNodeOwner,
    triggerAdminReconcile, updateCatalogEntry, updateNode, withdrawCatalogEntry,
} from '@dhbw-cloud/os-mgt-client';
import { normalizeObjectResponse } from './util-project.jsx';
import { withGatedAreas } from './feature-gates.js';

// planProjectSplit (POST /v1/nodes/split, allocation_leaves) written the way the generated client writes its operations, because the client this UI takes from npm (0.8.73) predates it; once a client with planProjectSplit is taken, the named import replaces it.
const planProjectSplit = (options) => options.client.post({
    url: '/v1/nodes/split',
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
});

// The resource estimator (GET /v1/estimate/options, POST /v1/estimate, POST /v1/estimate/describe) written the same way, for the same reason: the client from npm predates it.
const getEstimateOptions = (options) => options.client.get({ url: '/v1/estimate/options', ...options });
const postEstimate = (options) => options.client.post({
    url: '/v1/estimate',
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
});
const postEstimateDescribe = (options) => options.client.post({
    url: '/v1/estimate/describe',
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
});
// The portal assistant (POST /v1/assistant/ask), by hand for the same reason.
const postAssistantAsk = (options) => options.client.post({
    url: '/v1/assistant/ask',
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
});

// The personal LLM project (GET and POST /v1/areas/llm/auto-project, DELETE /v1/areas/llm/auto-project/declined) by hand for the same reason.
const getLlmAutoProjectState = (options) => options.client.get({ url: '/v1/areas/llm/auto-project', ...options });
const postLlmAutoProject = (options) => options.client.post({ url: '/v1/areas/llm/auto-project', ...options });
const deleteLlmAutoProjectDeclined = (options) => options.client.delete({ url: '/v1/areas/llm/auto-project/declined', ...options });

// useNodesApi wraps every node-tree SDK operation with uniform error handling,
// so views and modals never deal with transport envelopes, headers or the
// hey-api error shape. Every function either returns clean data or THROWS an
// Error with the server's message — callers handle errors in one place
// (typically useAsyncRefresh's onError or a try/catch around a submit).
//

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function unwrapObject(res) {
    if (apiErrorMessage(res)) throw apiError(res);
    return normalizeObjectResponse(res);
}

function unwrapArray(res) {
    if (apiErrorMessage(res)) throw apiError(res);
    const data = res?.data ?? res;
    return Array.isArray(data) ? data : [];
}

function unwrapVoid(res) {
    if (apiErrorMessage(res)) throw apiError(res);
}

// Every listing answers with { items, total }: total counts the matches BEFORE
// the page was cut, so a caller can always tell a complete list from the first
// page of a longer one. Nothing in this UI may show a list without knowing that.
function unwrapPage(res) {
    if (apiErrorMessage(res)) throw apiError(res);
    const data = normalizeObjectResponse(res);
    const items = Array.isArray(data.items) ? data.items : [];
    return { items, total: Number.isInteger(data.total) ? data.total : items.length };
}

// PAGE_SIZE is one page of tree children or search hits — small enough that a
// course budget with hundreds of student projects arrives in readable chunks
// and the DOM never holds more rows than someone asked to see.
export const PAGE_SIZE = 50;

export function useNodesApi() {
    const client = useClient('projects');

    // Null when this deployment has no Cloud Projects section: there is no API
    // to talk to, and callers (cloud-status.jsx) gate their queries on getting
    // an api back. Before the client became a build-time dependency, its
    // failure to load produced the same null by accident.
    const enabled = cloudProjectsEnabled;

    return useMemo(() => {
        if (!enabled) return null;

        // Lists that grow with one person's own work — the projects they own,
        // the budgets delegated to them, the decisions on their desk. These are
        // bounded by what a human can keep track of, so they are fetched in one
        // go; the views say so when the cap is ever hit rather than pretending
        // the list is complete.
        const BOUNDED = { limit: 500, offset: 0 };

        return {
            // ── Configuration ────────────────────────────────────────────
            // The resources of an area whose gate is closed for the viewer are left out here, once for every view (withGatedAreas).
            getConfig: async () =>
                withGatedAreas(unwrapObject(await getConfig({ client }))),

            // ── Reading the tree ─────────────────────────────────────────
            getNode: async (id) =>
                unwrapObject(await getNode({ client, path: { id } })),
            // The one list that has no natural bound: a course budget holds as
            // many projects as it has students. Loaded one page at a time.
            // A budget's projects come as its allocations (kind 'project' or
            // 'allocation' asks for those), each carrying its whole `project`.
            //
            // The filters narrow and order on the server (see ChildFilter in
            // the API): the browser only ever holds the page it shows. Empty
            // values are left out of the query rather than sent as "".
            listChildren: async (id, { limit = PAGE_SIZE, offset = 0, kind, q, status, group, groupMode, sort, order, deep, area } = {}) => {
                const query = { limit, offset };
                if (area) query.area = area;
                if (deep) query.deep = true;
                if (kind) query.kind = kind;
                if (q) query.q = q;
                if (status?.length) query.status = status.join(',');
                if (group) query.group = group;
                if (group && groupMode) query.group_mode = groupMode;
                if (sort) query.sort = sort;
                if (sort && order) query.order = order;
                return unwrapPage(await listNodeChildren({ client, path: { id }, query }));
            },
            // Full-text search over everything below the budgets the caller
            // manages. Server-side because the tree is no longer fully loaded.
            searchNodes: async (q, { limit = PAGE_SIZE, offset = 0 } = {}) =>
                unwrapPage(await searchNodes({ client, query: { q, limit, offset } })),
            listMine: async () =>
                unwrapPage(await listMyNodes({ client, query: BOUNDED })),
            listMyBudgets: async () =>
                unwrapPage(await listMyBudgets({ client, query: BOUNDED })),
            // scope 'direct' = requests nobody else manages, 'subtree' = everything
            // below my budgets, including what a sub-budget's manager should handle.
            listToManage: async (scope = 'direct') =>
                unwrapPage(await listNodesToManage({ client, query: { ...BOUNDED, scope } })),
            listEligibleForMe: async () =>
                unwrapPage(await listEligibleBudgets({ client, query: BOUNDED })),
            listEligibleForOwner: async (ownerTokens) =>
                unwrapPage(await listEligibleBudgetsForOwner({
                    client, query: { ...BOUNDED, owner_token: ownerTokens },
                })),

            // ── Creating and editing ─────────────────────────────────────
            createNode: async (body) =>
                unwrapObject(await createNode({ client, body, headers: JSON_HEADERS })),
            updateNode: async (id, body) =>
                unwrapObject(await updateNode({ client, path: { id }, body, headers: JSON_HEADERS })),
            requestChange: async (id, body) =>
                unwrapObject(await requestNodeChange({ client, path: { id }, body, headers: JSON_HEADERS })),

            // ── Lifecycle decisions ──────────────────────────────────────
            // expectedRevision is the revision of the node the approver saw: the server refuses (409) when the request changed since.
            approve: async (id, expectedRevision, modifiedLimit = null) =>
                unwrapObject(await approveNode({
                    client, path: { id },
                    body: { expected_revision: expectedRevision, ...(modifiedLimit ? { modified_limit: modifiedLimit } : {}) },
                    headers: JSON_HEADERS,
                })),
            reject: async (id, reason) =>
                unwrapObject(await rejectNode({
                    client, path: { id },
                    body: reason ? { reason } : {},
                    headers: JSON_HEADERS,
                })),
            // With deleteNow the project is also marked for deletion for good.
            release: async (id, { deleteNow = false } = {}) =>
                unwrapObject(await releaseNode({
                    client, path: { id }, body: deleteNow ? { delete: true } : {}, headers: JSON_HEADERS,
                })),
            requestDeletion: async (id) =>
                unwrapObject(await requestNodeDeletion({ client, path: { id } })),

            // ── Structural operations ────────────────────────────────────
            move: async (id, newParentId) =>
                unwrapObject(await reparentNode({
                    client, path: { id }, body: { new_parent_id: newParentId }, headers: JSON_HEADERS,
                })),
            transferOwner: async (id, newOwner) =>
                unwrapObject(await transferNodeOwner({
                    client, path: { id }, body: { new_owner: newOwner }, headers: JSON_HEADERS,
                })),
            // ── Allocations (allocation_leaves) ──────────────────────────
            // How a project of `limit` in total would be paid for by the budgets the caller may request from (or only budgetIds): { parts: [{ budget_id, budget_name, budget_path, limit, auto_approved, termination_date }], unplaced? }. Nothing is written.
            planSplit: async ({ limit, terminationDate, budgetIds } = {}) =>
                unwrapObject(await planProjectSplit({
                    client,
                    body: {
                        limit,
                        ...(terminationDate ? { termination_date: terminationDate } : {}),
                        ...(budgetIds?.length ? { budget_ids: budgetIds } : {}),
                    },
                })),
            // ── Resource estimator ───────────────────────────────────────
            // What an estimate can be made of: tools with their profiles, workspace kinds, the flavours the caller may use (under budgetId, or under any budget of theirs), GPU classes, describe_enabled.
            estimateOptions: async ({ budgetId } = {}) =>
                unwrapObject(await getEstimateOptions({ client, ...(budgetId ? { query: { budget_id: budgetId } } : {}) })),
            // The estimate of input ({ llm | cloud | workspaces, level }): { input, result: { limit, llm, cloud, workspaces, assumptions, warnings }, budget? }. Nothing is written.
            estimate: async ({ input, budgetId, terminationDate } = {}) =>
                unwrapObject(await postEstimate({
                    client,
                    body: { ...input, ...(budgetId ? { budget_id: budgetId } : {}), ...(terminationDate ? { termination_date: terminationDate } : {}) },
                })),
            // A description in free text, read by the platform's language model into the estimator's input: { described: { input, assumptions, corrections }, result, budget? }.
            estimateDescribe: async ({ description, budgetId, terminationDate } = {}) =>
                unwrapObject(await postEstimateDescribe({
                    client,
                    body: { description, ...(budgetId ? { budget_id: budgetId } : {}), ...(terminationDate ? { termination_date: terminationDate } : {}) },
                })),
            // ── Portal assistant (read only) ─────────────────────────────
            // A question in the person's own words, answered by the platform's model from the read tools of /mcp as the caller: { answer, tool_calls: [{ name, arguments, ok, error?, result? }], stopped?, model, usage, stage }. history: earlier turns [{ role: 'user' | 'assistant', content }].
            askAssistant: async ({ question, history = [] }) =>
                unwrapObject(await postAssistantAsk({ client, body: { question, history } })),
            // Another allocation of a project from budgetId: asked for by its owner or admins under the budget's rules, or granted by a manager of the budget (then a reason is required).
            addAllocation: async ({ projectId, budgetId, limit, reason, terminationDate }) =>
                unwrapObject(await createNode({
                    client,
                    body: {
                        kind: 'allocation', project_id: projectId, parent_id: budgetId, limit, reason,
                        ...(terminationDate ? { termination_date: terminationDate } : {}),
                    },
                    headers: JSON_HEADERS,
                })),
            // Ends an allocation: given back by the project's holders, withdrawn by its budget's managers. The project goes on with its other allocations.
            endAllocation: async (id) =>
                unwrapObject(await releaseNode({ client, path: { id }, body: {}, headers: JSON_HEADERS })),
            // Extends the project without this allocation: it runs out at its own end, the project goes on with the others (release with at_end).
            endAllocationAtEnd: async (id) =>
                unwrapObject(await releaseNode({ client, path: { id }, body: { at_end: true }, headers: JSON_HEADERS })),
            // Takes a group given access in OpenStack off a project.
            removeExternalGroup: async (id, groupId) =>
                unwrapObject(await removeNodeExternalGroup({ client, path: { id, groupId } })),
            // Replaces the node's own attribute groups as a whole.
            setAttributes: async (id, attributes) =>
                unwrapObject(await setNodeAttributes({
                    client, path: { id }, body: { attributes }, headers: JSON_HEADERS,
                })),
            adopt: async (id, body) =>
                unwrapObject(await promoteNode({ client, path: { id }, body, headers: JSON_HEADERS })),
            deleteNode: async (id) =>
                unwrapVoid(await deleteNode({ client, path: { id } })),
            // What a project — or everything below a budget — used, per day
            // and per project; { from, to } are YYYY-MM-DD, both included.
            nodeUsage: async (id, period) =>
                unwrapObject(await getNodeUsage({ client, path: { id }, query: period })),

            // ── Personal LLM project ─────────────────────────────────────
            // { declined, offer, project? }: whether the caller deleted the project the service created for them (then none is created again on its own), whether budgets would give one now, and the project where one exists.
            getLlmAutoProject: async () => unwrapObject(await getLlmAutoProjectState({ client })),
            // Creates it for the caller (body-less POST, idempotent): { status: created|exists|declined|no_offer, project? }.
            createLlmAutoProject: async () => unwrapObject(await postLlmAutoProject({ client })),
            // Undoes having declined it: the next request of the LLM service (chat, Overleaf, a new key) creates it again.
            resetLlmDeclined: async () => unwrapVoid(await deleteLlmAutoProjectDeclined({ client })),

            // ── Root-admin surface ───────────────────────────────────────
            // Whether the signed-in person may act on behalf of others (a root admin) and for whom this request acted.
            getActAs: async () => unwrapObject(await getActAs({ client })),
            // Only the COUNT is wanted, so ask for one row: the listing reports
            // how many matches it was cut from, which makes the badge exact
            // without fetching a single row it would ever show.
            countToManage: async (scope = 'direct') =>
                unwrapPage(await listNodesToManage({ client, query: { limit: 1, offset: 0, scope } })).total,
            // Same trick, for the question the header asks about the budget
            // view: does this user manage anything? Rows are not wanted, only
            // whether there are any.
            countMyBudgets: async () =>
                unwrapPage(await listMyBudgets({ client, query: { limit: 1, offset: 0 } })).total,
            getReconcileStatus: async () => {
                const res = await getAdminReconcileStatus({ client });
                // 503 = the reconciler is switched off in this environment. Not
                // an error: the panel simply has nothing to show.
                if (res.response?.status === 503) return null;
                return unwrapObject(res);
            },
            triggerReconcile: async () => unwrapObject(await triggerAdminReconcile({ client })),
            // Every project's consumption, with euro values where prices are set.
            usageReport: async (period) => unwrapObject(await getUsageReport({ client, query: period })),
            // The availabilities of the resource catalogue (networks, images,
            // flavours), managed here instead of in the deployment.
            listCatalog: async () => unwrapArray(await listCatalog({ client })),
            catalogEntry: async (id) => unwrapObject(await getCatalogEntry({ client, path: { id } })),
            addCatalogEntry: async (body) =>
                unwrapObject(await addCatalogEntry({ client, body, headers: JSON_HEADERS })),
            updateCatalogEntry: async (id, body) =>
                unwrapObject(await updateCatalogEntry({ client, path: { id }, body, headers: JSON_HEADERS })),
            withdrawCatalogEntry: async (id) => unwrapObject(await withdrawCatalogEntry({ client, path: { id } })),
            restoreCatalogEntry: async (id) => unwrapObject(await restoreCatalogEntry({ client, path: { id } })),
            removeCatalogEntry: async (id) => unwrapVoid(await removeCatalogEntry({ client, path: { id } })),
            // The people to act on behalf of come from the same principal search
            // that fills every token field — there is no separate list, because
            // it would expose the same addresses behind a second door.
            searchIdentities: async (q, limit) => {
                const data = unwrapObject(await searchPrincipals({ client, query: { q, limit: Math.min(limit || 10, 10) } }));
                return (data?.users || []).map(email => ({ email, label: email }));
            },

            // ── Principal search (token pickers) ─────────────────────────
            // Returns ready-to-use tokens: groups (matched on name, display name
            // or description) followed by users (matched on their email address
            // only, and only for a non-empty query — staff are not browsable).
            // Same endpoint as searchPrincipals, but keeping the group labels
            // and descriptions the autocomplete shows under each option.
            searchPrincipalDetails: async (q, limit = 10) => {
                const data = unwrapObject(await searchPrincipals({ client, query: { q, limit } }));
                return [
                    ...(data?.groups || []).filter(g => g?.token),
                    ...(data?.users || []).map(email => ({ token: `user:${email}`, description: null })),
                ];
            },
            searchPrincipals: async (q, limit = 10) => {
                const res = await searchPrincipals({ client, query: { q, limit } });
                const err = apiErrorMessage(res);
                if (err) throw new Error(err);
                return [
                    ...(res?.data?.groups || []).map(g => g?.token).filter(Boolean),
                    ...(res?.data?.users || []).map(email => `user:${email}`),
                ];
            },

            // ── API tokens ───────────────────────────────────────────────
            // Named apiToken*, not token*, although the SDK operations are
            // listTokens/createToken/deleteToken: in this service a "token"
            // is already a principal in the quota tree (`group:…`, `user:…`),
            // and those appear all over this file. These are credentials.
            listApiTokens: async () =>
                unwrapObject(await listTokens({ client }))?.tokens ?? [],
            // The response that creates a token is the only place the secret
            // exists in readable form — the server keeps a hash. os-mgt-api
            // answers 201 with the token itself, dynamic-zones 200 with it
            // wrapped; both facades hand the caller the same plain object.
            // ttlHours as the API defines it: 0 means the configured default,
            // -1 a token that never expires.
            createApiToken: async ({ readOnly = false, description = '', ttlHours = 0 } = {}) =>
                unwrapObject(await createToken({
                    client,
                    body: { read_only: readOnly, description, ttl_hours: ttlHours },
                    headers: JSON_HEADERS,
                })),
            deleteApiToken: async (id) =>
                unwrapVoid(await deleteToken({ client, path: { id } })),
        };
    }, [client, enabled]);
}
