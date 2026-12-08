// Names the cached server state of the projects section. See the dyndns
// counterpart for the reasoning; keys are arrays so a prefix invalidates
// everything below it.
//
// `tree()` is the prefix every list of nodes sits under, because almost every
// write moves a node between those lists: approving a request takes it out of
// "to manage" and into "mine", a new sub-budget changes both the parent's usage
// and the eligible-budget list. Invalidating the prefix is honest about that
// and costs one round trip; enumerating which of the six lists each write
// affects is the kind of bookkeeping that is wrong within a month.
export const projectKeys = {
    tree: () => ['projects', 'tree'],
    mine: () => ['projects', 'tree', 'mine'],
    myBudgets: () => ['projects', 'tree', 'my-budgets'],
    toManage: (scope) => ['projects', 'tree', 'to-manage', scope],
    eligibleForMe: () => ['projects', 'tree', 'eligible-for-me'],
    eligibleForOwner: (tokens) => ['projects', 'tree', 'eligible-for-owner', tokens],
    node: (id) => ['projects', 'tree', 'node', id],
    // Keyed by LIMIT, not by offset: a node's children are one query holding
    // the first N rows, and "show more" raises N. Offset-keyed pages would put
    // one branch in several cache entries that have to be stitched back
    // together in the view — which is how this ended up outside the cache in
    // the first place, and with it the bug that a move left the tree showing
    // two different answers until a reload.
    children: (id, limit) => ['projects', 'tree', 'children', id, limit],
    // The project table under a budget: one entry per filter, sort and page.
    budgetProjects: (id, params) => ['projects', 'tree', 'budget-projects', id, params],
    search: (q, offset) => ['projects', 'tree', 'search', q, offset],
    // A proposed split of a new project over budgets (POST /v1/nodes/split): what the budgets grant depends on the tree, so it lives under tree() and follows every write.
    split: (params) => ['projects', 'tree', 'split', params],
    // The personal LLM project's state (declined, offer, the project): deleting or creating a project changes it, so it lives under tree() as well.
    llmAutoProject: () => ['projects', 'tree', 'llm-auto-project'],
    config: () => ['projects', 'config'],
    rootStatus: () => ['projects', 'root-status'],
    // Root admins' view of the availabilities; a change there also changes
    // config() (what is offered) and tree() (the stored limits).
    catalog: () => ['projects', 'catalog'],
    catalogEntry: (id) => ['projects', 'catalog', id],
    // Consumption is collected once a day and no write in the tree changes the
    // past, so it lives outside tree() and is not invalidated by edits.
    usage: (id, period) => ['projects', 'usage', id, period],
    usageReport: (period) => ['projects', 'usage-report', period],
    // Deliberately outside tree(): a credential is not a node, and no write in
    // the tree changes the list of tokens.
    apiTokens: () => ['projects', 'api-tokens'],
};
