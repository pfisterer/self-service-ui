import { useCallback, useEffect, useMemo, useState } from 'react';
import { Inbox } from 'lucide-react';
import { Alert, Anchor, Badge, Box, Button, Checkbox, Flex, Group, Loader, Paper, SegmentedControl, Stack, Text, Title } from '@mantine/core';
import { Loading, LoadError } from '/helper/query-state.jsx';
import { useAuth } from '/providers/auth.jsx';
import { useConfirm } from '/providers/confirm.jsx';
import { useErrorModal } from '/providers/error-modal.jsx';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDebouncedValue } from '@mantine/hooks';
import { NavTree, TreeFilter, useExpandAll, useTreeExpansion } from '/helper/tree.jsx';
import { PAGE_SIZE, useNodesApi } from './api-nodes.jsx';
import { projectKeys } from './query-keys.js';
import { BudgetCard } from './card-budget.jsx';
import { ProjectCard } from './card-project.jsx';
import { BudgetTree, budgetResultsToTreeData, budgetsToTreeData, budgetChildCount } from './component-budget-tree.jsx';
import { BudgetProjectsTable } from './component-budget-projects.jsx';
import { ProjectPanel, panelTab } from './project-tile.jsx';
import { RetireModal } from './modal-retire.jsx';
import { DecisionModal } from './modal-decide.jsx';
import { BudgetFormModal } from './modal-budget-form.jsx';
import { ProjectFormModal } from './modal-project-form.jsx';
import { AllocationModal } from './modal-allocation.jsx';
import { useEndAllocation } from './component-allocations.jsx';
import { NodeInspectModal, TAB_USAGE } from './modal-inspect.jsx';
import { useNodeDialog } from './use-node-dialog.jsx';
import { useProjectConfig } from './projects.jsx';
import { useTranslation } from 'react-i18next';
import { useLocation, useRouter } from 'wouter';
import { childrenById, COLOR, formatError, getAuthUserEmail, holdsProject, isAllocation, isBudget, projectActions, requestedBy, requestTypes, requestType } from './util-project.jsx';
import { linkedBudgetId, linkedPaths } from './project-link.js';
import { NodeStatusBadge } from './component-common.jsx';
import { useCloudStatus } from './cloud-status.jsx';

// How long typing pauses before a search is sent.
const SEARCH_DEBOUNCE_MS = 300;

// How long a loaded branch counts as fresh. Long enough that opening a node
// does not fetch it twice (see childQuery), short enough that a branch someone
// leaves sitting open is re-read when they come back to it. Changes made in
// this view do not wait for it — every write invalidates.
const CHILDREN_STALE_MS = 30_000;

// MyBudgetsView is a master-detail tree navigator: the left side shows the
// budgets the user manages as an expandable tree (sub-budgets load lazily on
// expand, one page at a time), the right side shows the selected budget with
// its usage, access rules and actions, and below it a table of the projects
// paid from it. Projects are not in the tree: a budget for all students of a
// location holds hundreds, which buried the budget structure and could only be
// scrolled, not filtered. The table filters, sorts and pages on the server. Delegating resources =
// creating a sub-budget with someone else in "Managed by" — there is
// deliberately no separate "delegation" concept.
//
// The left panel has three modes, and only ever one of them at a time:
//   tree     — browsing; children are fetched per node, page by page
//   search   — a flat list of hits from the server, across the whole subtree
//   waiting  — a flat list of what needs a decision
// Search and the waiting inbox are flat because the tree is no longer loaded in
// full: it cannot be filtered in the browser, and unfolding it down to a few
// matches would be slower and harder to read than naming their budget.
const EMPTY_PAGE = { items: [], total: 0 };

// The selected node is in the URL (/budgets/<id>, this view is mounted at /budgets), so a link to a budget or a
// project can be sent: opening it selects the node and opens the tree down to
// it. A node that does not exist, or that the viewer may not see, falls back to
// the first budget with a note saying so.
export function MyBudgetsView({ params }) {
    const { t } = useTranslation();
    const api = useNodesApi();
    const queryClient = useQueryClient();
    const { user } = useAuth();
    const { showError } = useErrorModal();
    const confirm = useConfirm();
    const config = useProjectConfig();
    const cloudStatus = useCloudStatus();
    const userEmail = getAuthUserEmail(user);

    const [includeSubtree, setIncludeSubtree] = useState(false);
    const scope = includeSubtree ? 'subtree' : 'direct';

    // The three lists this view is built from. Independent queries, so a
    // failing eligible-budget lookup does not blank out the tree.
    const [myBudgetsQuery, eligibleQuery, waitingQuery] = useQueries({
        queries: [
            { queryKey: projectKeys.myBudgets(), queryFn: () => api.listMyBudgets(), enabled: !!api },
            { queryKey: projectKeys.eligibleForMe(), queryFn: () => api.listEligibleForMe(), enabled: !!api },
            { queryKey: projectKeys.toManage(scope), queryFn: () => api.listToManage(scope), enabled: !!api },
        ],
    });
    // `?? EMPTY_PAGE` rather than an inline literal: a fresh object each render
    // would defeat every useMemo downstream that keys on this.
    const myBudgets = myBudgetsQuery.data ?? EMPTY_PAGE;
    const waiting = waitingQuery.data ?? EMPTY_PAGE;
    // Budgets that accept a request for a sub-budget — a budget may take project
    // requests while refusing sub-budgets (allow_sub_budget_requests). Offering
    // one anyway would produce a request the server rejects.
    const budgetRequestTargets = useMemo(
        () => (eligibleQuery.data?.items ?? []).filter(b => b.allow_sub_budget_requests !== false),
        [eligibleQuery.data]);
    // How many rows of a node's children to hold, per node. "Show more" raises
    // this; the query key follows it, so the cache keeps one entry per branch
    // instead of a pile of pages the view would have to stitch together.
    const [limits, setLimits] = useState({});
    const [selectedNode, setSelectedNode] = useState(null);
    const [, navigate] = useLocation();
    const router = useRouter();
    const linkedId = params?.id ?? null;
    const [search, setSearch] = useState('');
    const [extraResults, setExtraResults] = useState([]);
    // '' = the whole tree; 'waiting' = everything that needs a decision; the
    // rest narrow that down to one kind of request (see REQUEST_TYPES).
    const [filter, setFilter] = useState('');
    // Everything awaiting this user's decision — one request, where finding the
    // same nodes in the tree would mean expanding it all. By default that is
    // what nobody else manages; a request inside a delegated sub-budget belongs
    // to its manager and would otherwise bury the own ones (a root admin would
    // see the whole organization).
    const dlg = useNodeDialog();
    const [budgetForm, setBudgetForm] = useState(null); // { mode, parent?, node? } | null
    // The new layout (gate ui-v2): a project of the table opens in the side panel ({ node, tab }).
    const uiV2 = cloudStatus.uiV2;
    const [panel, setPanel] = useState(null);
    // A project from a budget's table is its allocation's copy, without its history: the panel gets the project as it is stored, as the dialogs do.
    const openPanel = (node, tab = 'overview') => (node?.kind === 'project' && !node.history
        ? api.getNode(node.id).catch(() => node).then(full => setPanel({ node: full ?? node, tab }))
        : setPanel({ node, tab }));
    const endAllocation = useEndAllocation();

    // Which of the managed budgets are drawn at the top.
    //
    // A manager of a budget is often also in the admin_scope of budgets nested
    // under it, and my-budgets returns that as a flat list — so the ones that
    // are already reachable by expanding another entry have to be left out, or
    // they appear twice: once at the top and once in their real place.
    //
    // The test is the whole ANCESTOR chain, not the direct parent. Comparing
    // parents breaks as soon as the chain skips a level, and it skips exactly
    // where it is most likely to: the node in between belongs to someone else,
    // so it is not in this list at all. Observed on staging on 2026-08-25 — a
    // root admin also managing a budget under an unmanaged faculty budget saw
    // both of theirs drawn twice.
    //
    // ancestor_ids is missing when the API is older than this UI, which is the
    // normal state for a few minutes during a rollout. Falling back to the
    // parent check keeps the view working with the old, occasionally doubled
    // result rather than treating every budget as a root.
    const rootBudgets = useMemo(() => {
        const managedIds = new Set(myBudgets.items.map(b => b.id));
        return myBudgets.items.filter(b => (
            b.ancestor_ids
                ? !b.ancestor_ids.some(id => managedIds.has(id))
                : !managedIds.has(b.parent_id)
        ));
    }, [myBudgets]);

    // Budgets the user may request from but does not manage, shown read-only in
    // the tree: a requester sees where their requests draw from and how full it
    // is. The server already hands them exactly this (eligible-for-me carries
    // the usage rollup). Not expandable — listing children is a manager's view —
    // so child_count is dropped, and request_only marks the rows and gates the
    // card's actions. Direct parent managed = already reachable in the tree.
    const requestableOnly = useMemo(() => {
        const managedIds = new Set(myBudgets.items.map(b => b.id));
        return (eligibleQuery.data?.items ?? [])
            .filter(b => !managedIds.has(b.id) && !managedIds.has(b.parent_id))
            .map(b => ({ ...b, child_count: 0, request_only: true }));
    }, [myBudgets, eligibleQuery.data]);

    // The node a link names, fetched only when it is not the one in hand —
    // after a click in the tree the URL already matches the selection.
    const linkedQuery = useQuery({
        queryKey: projectKeys.node(linkedId),
        queryFn: () => api.getNode(linkedId),
        enabled: !!api && !!linkedId && selectedNode?.id !== linkedId,
        retry: false,
    });
    const linked = linkedId && selectedNode?.id !== linkedId ? linkedQuery.data : null;
    // A missing node (404) and one the viewer may not see (403) both end here.
    const linkMissing = !!linkedId && selectedNode?.id !== linkedId && !linkedQuery.isPending && !linkedQuery.data;

    // Nothing picked yet falls back to the first root, so the detail panel is
    // never empty for someone who manages something. Derived rather than written
    // into state when the roots arrive: an effect that "selects the first one"
    // also has to decide what to do when the list changes under it. While a
    // linked node is loading nothing is shown, so the first root does not
    // flash up before it.
    const linkLoading = !!linkedId && selectedNode?.id !== linkedId && linkedQuery.isPending;
    const selected = linkLoading ? null
        : (linked ?? selectedNode ?? rootBudgets[0] ?? requestableOnly[0] ?? null);
    const linkTo = (node) => `${window.location.origin}${router.base}/${encodeURIComponent(node.id)}`;

    const childLimit = (nodeId) => limits[nodeId] ?? PAGE_SIZE;
    const childQuery = (nodeId) => ({
        queryKey: projectKeys.children(nodeId, childLimit(nodeId)),
        queryFn: () => api.listChildren(nodeId, { limit: childLimit(nodeId), kind: 'budget' }),
        // Not a caching nicety, a correctness one for the pair below: with the
        // default of 0 the row that onLoadChildren just fetched is stale the
        // moment it arrives, so the query mounting behind it fetches the same
        // branch a second time. Every first expand would cost two requests.
        // Writes invalidate regardless of this, so nothing goes stale unseen.
        staleTime: CHILDREN_STALE_MS,
        // A node that was expanded and has since been deleted or released keeps
        // its entry in the expansion state, so its query outlives it and answers
        // 404. Nothing renders for it — it is not in the tree any more — and the
        // default three retries would repeat that on every invalidation. Fail
        // once and stay quiet.
        retry: false,
    });

    // Lazy loading: the tree calls this the first time a node with children is
    // opened. It only warms the cache — the query below is what the view reads,
    // and it starts as soon as the node counts as expanded. Going through
    // fetchQuery rather than the api directly means the two share one cache
    // entry, so this is not a second request.
    //
    // Awaited, and errors propagate on purpose: that is what gives the row its
    // spinner and its in-place failure marker instead of a modal that loses the
    // context. A rejected load is not remembered as loaded, so collapsing and
    // reopening retries it.
    const loadChildren = (nodeId) => queryClient.fetchQuery(childQuery(nodeId));

    // The open branches, remembered per browser, so the tree comes back as the viewer last left it (helper/tree.jsx's useTreeExpansion). The first level starts open: collapsed, the tree shows a manager their own budgets and nothing about what is in them, and the first click is then always the same one. What is stored are the branches opened or closed from that; expand-all is remembered beside them (useExpandAll below), and closing a branch by hand ends it.
    const rootIdSet = useMemo(() => new Set(rootBudgets.map(b => b.id)), [rootBudgets]);
    const expansion = useTreeExpansion({ storageKey: 'self-service.budget-tree.expansion', defaultOpen: (id) => rootIdSet.has(id) });

    // The branches currently open: the roots left open and every budget opened below them. This — not a Map the view maintains — is what decides which children are fetched, so expansion and data cannot disagree.
    const openKey = [...rootBudgets.filter(b => budgetChildCount(b) > 0 && expansion.isOpen(b.id)).map(b => b.id), ...expansion.opened.filter(id => !rootIdSet.has(id))].join('\u0000');
    const openIds = useMemo(() => (openKey ? openKey.split('\u0000') : []), [openKey]);

    // One query per open branch, under the shared `tree()` prefix — so every
    // write already invalidates them and the tree refreshes itself. That is the
    // whole point of the rewrite: the children used to live in component state,
    // where `invalidates: [projectKeys.tree()]` could not reach them and a
    // hand-written refresh had to guess which branches to reload.
    //
    // `combine` has to keep its identity across renders, and childrenById has to
    // return a PLAIN OBJECT — see the note on that function. Pending branches are
    // simply absent: budgetsToTreeData reads that as "not loaded yet".
    const combineChildren = useCallback((results) => childrenById(openIds, results), [openIds]);
    const childrenMap = useQueries({
        queries: openIds.map(id => ({ ...childQuery(id), enabled: !!api })),
        combine: combineChildren,
    });

    // The "show more" row under a partly loaded budget: raise this branch's
    // limit. Fetched before the key moves so the rows do not blink out and back
    // in, and so MoreRow's spinner covers the wait.
    //
    // This refetches the branch rather than appending the next page — the same
    // trade the old refresh already made when it reloaded each open branch with
    // as many rows as were showing. It costs a bigger response on later clicks
    // and buys one cache entry per branch instead of a merge the view has to get
    // right on every path.
    const loadMoreChildren = async (nodeId) => {
        const next = childLimit(nodeId) + PAGE_SIZE;
        try {
            await queryClient.fetchQuery({
                queryKey: projectKeys.children(nodeId, next),
                queryFn: () => api.listChildren(nodeId, { limit: next, kind: 'budget' }),
            });
            setLimits(prev => ({ ...prev, [nodeId]: next }));
        } catch (e) {
            showError(formatError(e));
        }
    };

    // Everything the tree shows now sits under the `tree()` prefix, so one
    // invalidation reaches the lists AND every open branch — including the two
    // this view cannot name after a move, the one the node came from and the one
    // it went to. This used to walk the open branches by hand and rebuild the
    // page map wholesale, which is what left expansion and data disagreeing.
    //
    // Two things stay by hand, because neither is server state a key describes:
    // the selection (one node, and it has to be DROPPED when it vanishes) and
    // the header badge.
    const refresh = async () => {
        try {
            await queryClient.invalidateQueries({ queryKey: projectKeys.tree() });
            // The header badge shows the same number; a decision made here must
            // not leave it stale.
            cloudStatus.refresh();

            // Refresh the selected node too; drop the selection if it vanished
            // (deleted, released, moved out of sight).
            if (selectedNode) {
                const current = await api.getNode(selectedNode.id).catch(() => null);
                setSelectedNode(current);
                if (!current) navigate('/', { replace: true });
            }
        } catch (e) {
            showError(formatError(e));
        }
    };

    // Keyed on the root IDs and not on the root OBJECTS: a write that only changes a root's child_count (a move into one, say) hands back a new array but the same set of roots.
    const rootIds = rootBudgets.map(b => b.id).join('\u0000');

    // A linked node is opened in the tree: every budget on its way down from the
    // first one the viewer manages. What lies above that is not in their tree.
    // The paths leave out the root, which is open anyway where it is shown. A
    // project is found under every budget paying for it, so each of their ways
    // down is opened (linkedPaths).
    useEffect(() => {
        if (!linked) return;
        const shown = new Set(rootBudgets.map(b => b.id));
        const open = [];
        for (const path of linkedPaths(linked)) {
            let from = path.findIndex(id => shown.has(id));
            if (from < 0 && shown.has('root')) from = 0;
            if (from >= 0) open.push(...path.slice(from).filter(id => !open.includes(id)));
        }
        if (open.length === 0) return;
        expansion.expand(open);
        // `expansion` is new every render; listing it would re-run this on every toggle and re-open what the user just closed.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [linked?.id, rootIds]);

    // ── Search ──────────────────────────────────────────────────────────────
    // Server-side: the tree holds only the pages that were opened, so there is
    // nothing local to filter. Debounced, because it runs on every keystroke.
    const query = search.trim();
    const searching = query.length > 0;
    const filtering = filter !== '';

    // Debounced through the cache key instead of a timer that writes state:
    // typing back to an earlier term answers from the cache, and a slow response
    // for an old term can no longer overwrite a newer one.
    const [debouncedQuery] = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
    const searchQuery = useQuery({
        queryKey: projectKeys.search(debouncedQuery, 0),
        queryFn: () => api.searchNodes(debouncedQuery),
        enabled: !!api && debouncedQuery.length > 0,
    });
    // `extraResults` holds the pages appended by "show more"; the query owns the
    // first page, so a new search discards them by itself.
    const results = searching && searchQuery.data
        ? { items: [...searchQuery.data.items, ...extraResults], total: searchQuery.data.total }
        : null;
    const searchBusy = searching && (searchQuery.isFetching || query !== debouncedQuery);

    const loadMoreResults = async () => {
        try {
            const page = await api.searchNodes(query, { offset: results.items.length });
            setExtraResults(prev => [...prev, ...page.items]);
        } catch (e) {
            showError(formatError(e));
        }
    };

    // The two flat modes exclude each other: searching inside "what needs me"
    // would silently mean two filters at once, and neither control would say so.
    const changeSearch = (value) => {
        setSearch(value);
        setExtraResults([]);
        if (value.trim()) setFilter('');
    };
    const changeFilter = (value) => {
        setFilter(value);
        if (value) setSearch('');
    };

    const treeData = useMemo(
        () => budgetsToTreeData(t, [...rootBudgets, ...requestableOnly], childrenMap, loadMoreChildren),
        // loadMoreChildren reads the limits, which are part of the children's query keys and so of childrenMap.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [t, rootBudgets, requestableOnly, childrenMap],
    );
    // "Expand everything", remembered per browser: the tree loads a branch when it is opened, so the budgets open level by level as their children arrive. Switching it off goes back to the first level open.
    const expandAll = useExpandAll(expansion, treeData, { keepOpen: (id) => rootIdSet.has(id) });

    // Widening the scope only changes the inbox, not the tree. The scope is part
    // of that list's query key, so switching it IS the reload — no separate
    // fetch, and the previous scope stays cached for switching back.
    const changeScope = (subtree) => setIncludeSubtree(subtree);

    // Counts come from the inbox, not from the loaded tree: they must be right
    // before anything is expanded.
    const waitingCount = (type) => (type === 'waiting'
        ? waiting.items.length
        : waiting.items.filter(n => requestType(n) === type).length);

    // The list behind the current filter: everything waiting, or one kind of it.
    const waitingList = filter === 'waiting'
        ? waiting.items
        : waiting.items.filter(n => requestType(n) === filter);

    // Clicking a row selects it and puts it in the URL — replacing the entry, so
    // clicking through the tree does not fill the browser's history. Expanding
    // is handled by the tree itself (expandOnClick), which also triggers
    // onLoadChildren on first open.
    const select = (node) => {
        setSelectedNode(node);
        navigate(`/${encodeURIComponent(node.id)}`, { replace: true });
    };

    // New layout: a link to a project (from a mail, /projects?project=… for somebody who sees it through a budget) opens the project in its side panel over the budget paying for it, selected in the tree, instead of showing the project in place of a budget. linkedBudgetId prefers a budget the viewer manages.
    useEffect(() => {
        if (!uiV2 || linked?.kind !== 'project') return;
        const project = linked;
        const budgetId = linkedBudgetId(project, rootBudgets.map(b => b.id));
        // Panel and budget together, once the budget is known; a budget the viewer may not fetch leaves the project where it is, with its panel open.
        Promise.resolve(budgetId ? api.getNode(budgetId).catch(() => null) : null).then(budget => {
            setPanel({ node: project, tab: 'overview' });
            if (budget) select(budget);
        });
        // select and api are new every render; the link is what matters.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [uiV2, linked?.id]);

    const handleDelete = async (node) => {
        // Like deleting a project for good: it cannot be undone, so the name
        // has to be typed.
        const ok = await confirm({
            title: t('projects.budgets.deleteTitle', { name: node.name || node.id }),
            message: t('projects.budgets.deleteMessage'),
            typeToConfirm: node.name || node.id,
        });
        if (!ok) return;
        try {
            await api.deleteNode(node.id);
            refresh();
        } catch (e) {
            showError(formatError(e));
        }
    };

    // Central action dispatch for both node kinds.
    const handleAction = (action, node, tab) => {
        if (action === 'sub-budget') return setBudgetForm({ mode: 'create', parent: node });
        // From a read-only budget: request under it — `parent` preselects it.
        if (action === 'request-here') return setBudgetForm({ mode: 'request', parent: node });
        if (action === 'edit') {
            // Editing a budget IS delegating from its parent, so the form has
            // to offer the PARENT's resource scope: the child's own scope can
            // by definition never contain a resource it has not been given
            // yet, so a catalogue entry new to the platform would stay
            // invisible forever. When the parent is outside the caller's view
            // the node itself remains the fallback — the server enforces the
            // real boundary either way.
            const parent = [...myBudgets.items, ...Object.values(childrenMap).flatMap(p => p.items)]
                .find(b => b.id === node.parent_id) || null;
            return setBudgetForm({ mode: 'edit', node, parent });
        }
        if (action === 'delete') return handleDelete(node);
        // Giving back or withdrawing one allocation of a project, or letting the project go on without it after its end: a confirmation, no dialog.
        if (action === 'allocation-end' || action === 'allocation-end-alone') {
            return endAllocation(node, { holder: holdsProject(node.project, userEmail), resources: config?.resources, atEnd: action === 'allocation-end-alone' })
                .then(ok => ok && refresh());
        }
        // In the new layout a project's details are its side panel, not a dialog (a budget's stay the dialog).
        if (uiV2 && action === 'details' && node?.kind === 'project') return openPanel(node, panelTab(tab));
        // A project from a budget's table comes as its allocation's copy, without its history: the dialogs get the project as it is stored.
        if (node?.kind === 'project' && !node.history && ['change', 'details', 'release', 'delete-for-good'].includes(action)) {
            return api.getNode(node.id).catch(() => node).then(full => dlg.open(action, full ?? node, tab));
        }
        dlg.open(action, node, tab);
    };

    if (!api || !config || myBudgetsQuery.isPending) return <Loading />;
    if (myBudgetsQuery.isError) return <LoadError query={myBudgetsQuery} title={t('projects.budgets.loadError')} />;

    // The sub-budgets the viewer asked for, pending ones included — those they still manage; one handed over entirely to others is no longer theirs to see.
    const myRequests = myBudgets.items.filter(b => requestedBy(b, userEmail));
    // Somebody who manages nothing but what they requested themselves comes here to request sub-budgets and follow them: for them the page starts with that. Managers keep the view they run budgets with.
    const requesterView = !cloudStatus.isRoot && myBudgets.items.length === myRequests.length
        && (budgetRequestTargets.length > 0 || myRequests.length > 0);

    const resources = config.resources || [];
    // Which budgets' allocations are the viewer's to act on (managesAllocation).
    const managedIds = new Set(myBudgets.items.map(b => b.id));
    // Move targets: every budget visible in the tree.
    const loadedBudgets = Object.values(childrenMap).flatMap(p => p.items).filter(isBudget);
    const moveTargets = [
        ...myBudgets.items,
        ...loadedBudgets.filter(b => !myBudgets.items.some(r => r.id === b.id)),
    ];

    return (
        <Stack>
            <Group justify="space-between" align="center">
                <Text size="sm" c="dimmed">
                    {requestableOnly.length > 0
                        ? t('projects.budgets.introWithRequestable')
                        : t('projects.budgets.intro')}
                    {' '}
                    {t('projects.budgets.introSelect')}
                </Text>
                {!requesterView && budgetRequestTargets.length > 0 && (
                    <Button size="xs" variant="light" leftSection={<Inbox size="14" />}
                        onClick={() => setBudgetForm({ mode: 'request' })}>
                        {t('projects.actions.requestBudget')}
                    </Button>
                )}
            </Group>

            {requesterView && (
                <Paper withBorder p="md" radius="md">
                    <Stack gap="sm">
                        <Group justify="space-between" align="center" gap="sm">
                            <Stack gap={0}>
                                <Title order={5}>{t('projects.budgets.requestTitle')}</Title>
                                <Text size="xs" c="dimmed">{t('projects.budgets.requestHint')}</Text>
                            </Stack>
                            {budgetRequestTargets.length > 0 && (
                                <Button size="xs" leftSection={<Inbox size="14" />} ml="auto"
                                    onClick={() => setBudgetForm({ mode: 'request' })}>
                                    {t('projects.actions.requestBudget')}
                                </Button>
                            )}
                        </Group>
                        <Text fw={600} size="sm">{t('projects.budgets.myRequests')}</Text>
                        {myRequests.length === 0 ? (
                            <Text size="sm" c="dimmed">{t('projects.budgets.myRequestsNone')}</Text>
                        ) : (
                            <Stack gap={6}>
                                {myRequests.map(b => (
                                    <Group key={b.id} gap="sm" wrap="nowrap" justify="space-between">
                                        <Box style={{ minWidth: 0 }}>
                                            <Anchor component="button" type="button" size="sm" onClick={() => select(b)}>{b.name || b.id}</Anchor>
                                            {b.parent_name && (
                                                <Text size="xs" c="dimmed" truncate>{t('projects.budgets.requestedFrom', { name: b.parent_name })}</Text>
                                            )}
                                        </Box>
                                        <NodeStatusBadge status={b.status} size="sm" />
                                    </Group>
                                ))}
                            </Stack>
                        )}
                    </Stack>
                </Paper>
            )}

            {myBudgets.items.length === 0 && !requesterView && (
                <Alert color={COLOR.info} variant="light">
                    {budgetRequestTargets.length > 0
                        ? t('projects.budgets.noneCanRequest')
                        : t('projects.budgets.none')}
                </Alert>
            )}

            {/* The roots are fetched in one go — one person manages a handful of
                budgets. Say so rather than quietly drop the rest if that ever
                stops being true. */}
            {myBudgets.items.length < myBudgets.total && (
                <Alert color={COLOR.attention} variant="light">
                    {t('projects.budgets.shown', { shown: myBudgets.items.length, total: myBudgets.total })}
                </Alert>
            )}

            {(myBudgets.items.length > 0 || requestableOnly.length > 0) && (
                // align="flex-start": tree and detail panel each keep their
                // natural height — otherwise the panel card stretches to the
                // tree's height and its action bar floats far below the content.
                // The tree takes the width its rows need, within bounds; the
                // detail panel gets the rest. A fixed third for the tree left it
                // half empty on a flat tree and squeezed the project table next
                // to it into scrolling sideways.
                <Flex gap="md" align="flex-start" direction={{ base: 'column', md: 'row' }}>
                    {/* ── Tree navigation ────────────────────────────────── */}
                    <Box w={{ base: '100%', md: 'fit-content' }} miw={{ md: 240 }} maw={{ md: 380 }}
                        style={{ flexShrink: 0 }}>
                        <Paper withBorder p="xs" radius="md">
                            {/* Filter first, then search: the filter answers "what
                                needs me", the search "where is this one thing". */}
                            <SegmentedControl
                                fullWidth
                                size="xs"
                                mb="xs"
                                value={filter}
                                onChange={changeFilter}
                                data={[
                                    { value: '', label: t('projects.budgets.filterAll') },
                                    {
                                        value: 'waiting',
                                        label: (
                                            <Group gap="4" wrap="nowrap" justify="center">
                                                <span>{t('projects.budgets.filterWaiting')}</span>
                                                {waitingCount('waiting') > 0 && (
                                                    <Badge size="xs" circle color={COLOR.attention}>{waitingCount('waiting')}</Badge>
                                                )}
                                            </Group>
                                        ),
                                    },
                                ]}
                            />
                            {/* Both only say something about the waiting set, so they
                                appear with it: the kinds sort it, the checkbox decides
                                whose requests are in it — off, what nobody else
                                manages; on, also what the managers of delegated
                                sub-budgets have not handled. */}
                            {filtering && (
                                <>
                                    {waiting.items.length > 0 && (
                                        <SegmentedControl
                                            fullWidth
                                            size="xs"
                                            mb="xs"
                                            value={filter}
                                            onChange={changeFilter}
                                            data={[
                                                {
                                                    value: 'waiting',
                                                    label: t('projects.budgets.filterCount', {
                                                        label: t('projects.budgets.filterAll'),
                                                        count: waitingCount('waiting'),
                                                    }),
                                                },
                                                ...requestTypes(t).map(kind => ({
                                                    value: kind.value,
                                                    label: t('projects.budgets.filterCount', {
                                                        label: kind.label,
                                                        count: waitingCount(kind.value),
                                                    }),
                                                    disabled: waitingCount(kind.value) === 0,
                                                })),
                                            ]}
                                        />
                                    )}
                                    <Checkbox
                                        size="xs"
                                        mb="xs"
                                        label={t('projects.budgets.includeSubtree')}
                                        checked={includeSubtree}
                                        onChange={(e) => changeScope(e.currentTarget.checked)}
                                    />
                                    {/* The inbox is fetched in one go — a queue of
                                        decisions is meant to be worked off, not
                                        paged through. Say it if it ever overflows,
                                        because the counts above are then partial. */}
                                    {waiting.items.length < waiting.total && (
                                        <Text size="xs" c={COLOR.attention} mb="xs">
                                            {t('projects.budgets.openShown', { shown: waiting.items.length, total: waiting.total })}
                                        </Text>
                                    )}
                                </>
                            )}

                            {/* The search box and the expand-all toggle of the one tree (helper/tree.jsx); the toggle not while a flat list replaces the tree. */}
                            <Box mb="xs">
                                <TreeFilter size="xs" value={search} onChange={changeSearch} busy={searchBusy}
                                    label={t('projects.budgets.searchLabel')} placeholder={t('projects.budgets.searchPlaceholder')} clearLabel={t('projects.budgets.clearSearch')}
                                    expandAll={filtering ? null : expandAll} expandAllLabel={t('projects.budgets.expandAll')} collapseAllLabel={t('projects.budgets.collapseAll')} />
                            </Box>

                            {/* Searching and filtering each replace the tree with a flat NavTree, see budgetResultsToTreeData. */}
                            {/* No height of its own: a long tree scrolls with the
                                page instead of in a box with a second scrollbar. */}
                            <div>
                                {searching ? (
                                    <NavTree label={t('projects.budgets.searchLabel')} nodes={budgetResultsToTreeData(t, results?.items, { total: results?.total, onMore: loadMoreResults })}
                                        selectedId={selected?.id} onSelect={(n) => select(n.node)}
                                        empty={<Text size="sm" c="dimmed" ta="center" py="md">{searchBusy ? t('projects.budgets.searching') : t('projects.budgets.noMatches')}</Text>} />
                                ) : filtering ? (
                                    <NavTree label={t('projects.budgets.filterWaiting')} nodes={budgetResultsToTreeData(t, waitingList)}
                                        selectedId={selected?.id} onSelect={(n) => select(n.node)}
                                        empty={<Text size="sm" c="dimmed" ta="center" py="md">{t('projects.budgets.nothingWaiting')}</Text>} />
                                ) : (
                                    <BudgetTree
                                        data={treeData}
                                        expansion={expansion}
                                        selectedId={selected?.id}
                                        onSelect={select}
                                        onLoadChildren={loadChildren}
                                    />
                                )}
                            </div>
                        </Paper>
                    </Box>

                    {/* ── Detail panel: the selected node ────────────────── */}
                    <Box w="100%" style={{ flex: 1, minWidth: 0 }}>
                        {linkMissing && (
                            <Alert color={COLOR.attention} variant="light" mb="md">
                                {t('projects.budgets.linkMissing')}
                            </Alert>
                        )}
                        {linkLoading && <Loader size="sm" />}
                        {!selected && !linkLoading && (
                            <Alert color={COLOR.info} variant="light">
                                {t('projects.budgets.selectHint')}
                            </Alert>
                        )}
                        {selected && (isBudget(selected) ? (
                            <Stack>
                                <BudgetCard node={selected} resources={resources} v2={uiV2}
                                    link={linkTo(selected)}
                                    onAction={handleAction}
                                    manageable={!selected.request_only} />
                                {/* Listing a budget's projects is a manager's view;
                                    a budget one may only request under has none
                                    to show. Keyed by budget so its filters reset
                                    when another budget is picked. */}
                                {!selected.request_only && (
                                    <BudgetProjectsTable key={selected.id} budget={selected} resources={resources} v2={uiV2}
                                        onAction={handleAction}
                                        // A row opens the project's one dialog, as its
                                        // Edit or Details button does.
                                        // A row opens its project on what it consumes: the table shows only the summary of it.
                                        onOpen={(node, tab) => (uiV2 ? openPanel(node, tab)
                                            : handleAction(projectActions(node, { manager: true }).change ? 'change' : 'details', node, TAB_USAGE))} />
                                )}
                            </Stack>
                        ) : (
                            // A waiting allocation (the inbox) shows its project, with that allocation marked: the decision is on it.
                            <ProjectCard node={isAllocation(selected) ? (selected.project ?? selected) : selected} resources={resources}
                                focusId={isAllocation(selected) ? selected.id : null}
                                managedIds={managedIds} isRoot={cloudStatus.isRoot}
                                link={linkTo(selected)} perspective="manager" onAction={handleAction} />
                        ))}
                    </Box>
                </Flex>
            )}


            {uiV2 && (
                <ProjectPanel node={panel?.node ?? null} tab={panel?.tab ?? 'overview'}
                    ctx={{ resources, filter: 'all', perspective: 'manager', managedIds, isRoot: cloudStatus.isRoot }}
                    onTab={(tab) => setPanel(p => (p ? { ...p, tab } : p))} onClose={() => setPanel(null)}
                    onAction={handleAction} onOpen={(node, tab) => openPanel(node, tab || 'overview')} />
            )}

            {/* ── Dialogs (one instance per view) ────────────────────────── */}
            {/* Keyed like every other dialog here, and for a sharper reason: this
                form reads the node ONCE, into useForm's initialValues. Without a
                key the instance mounted with the view — before anything was
                selected — and every later "Edit" showed that first state: an empty
                name, the default quota, an empty "Managed by". Saving it would
                have renamed the budget to nothing and shrunk its limits to the
                defaults. */}
            <BudgetFormModal
                key={`budgetform:${budgetForm?.mode ?? 'closed'}:${budgetForm?.node?.id ?? budgetForm?.parent?.id ?? ''}`}
                opened={!!budgetForm}
                onClose={() => setBudgetForm(null)}
                onDone={refresh}
                // The whole catalogue, LaTeX included where its gate hides the area (budgetResources, withGatedAreas): what an auto-approve budget grants of it is the access to Overleaf.
                resources={config.budgetResources ?? resources}
                mode={budgetForm?.mode}
                parent={budgetForm?.parent}
                node={budgetForm?.node}
                eligibleBudgets={budgetRequestTargets}
                currentUserEmail={userEmail}
                moveTargets={moveTargets}
            />
            <DecisionModal key={`decidemodal:${dlg.key}`} opened={dlg.is('decide')} onClose={dlg.close} onDone={refresh}
                resources={resources} node={dlg.node}
                // A sub-budget managed through an ancestor is not among myBudgets; the selected one may be.
                myBudgets={selected ? [selected, ...myBudgets.items] : myBudgets.items} isRoot={cloudStatus.isRoot}
                onBudgetChanged={refresh} />
            <RetireModal key={`retiremodal:${dlg.key}`} opened={dlg.is('release') || dlg.is('delete-for-good')}
                mode={dlg.is('delete-for-good') ? 'delete' : 'release'} onClose={dlg.close} onDone={refresh} node={dlg.node} />
            {/* Adopting an import is the project dialog with an owner and a
                paying budget in front — same tabs, members correctable. */}
            <ProjectFormModal
                key={`adopt:${dlg.key}`}
                adopt
                opened={dlg.is('adopt')}
                onClose={dlg.close}
                onDone={refresh}
                resources={resources}
                roles={config.roles}
                node={dlg.node}
                myBudgets={myBudgets.items}
            />
            {/* A manager may edit a project of theirs, so the change dialog has to
                exist on this side too — not only in My Projects. On a pending
                request it amends in place; on an approved one their change takes
                effect at once where the budgets have room, since they would be the
                ones to approve it. */}
            <ProjectFormModal
                key={`change:${dlg.key}`}
                opened={dlg.is('change')}
                onClose={dlg.close}
                onDone={refresh}
                resources={resources}
                roles={config.roles}
                node={dlg.node}
                // The budget the project was opened under: its end and its
                // maximum project term bound the new end date. A sub-budget
                // managed through an ancestor is not among myBudgets.
                myBudgets={selected ? [selected, ...myBudgets.items] : myBudgets.items}
                isRoot={cloudStatus.isRoot}
                // A budget raised from the dialog: the tree, the selected budget and the badge follow.
                onBudgetChanged={refresh}
                // Opened from a budget's projects: a manager of it, who says
                // who pays, moves it and hands it over — the owner does not.
                asManager
                moveTargets={moveTargets}
                initialTab={dlg.tab}
            />
            {/* What one budget pays for a project: change it, or add another budget — a manager's from their own budgets. */}
            <AllocationModal
                key={`allocations:${dlg.key}:${dlg.tab ?? ''}`}
                opened={dlg.is('allocations')}
                onClose={dlg.close}
                onDone={refresh}
                project={dlg.is('allocations') ? dlg.node : null}
                initial={dlg.tab}
                resources={resources}
                myBudgets={selected && isBudget(selected) && !selected.request_only ? [selected, ...myBudgets.items.filter(b => b.id !== selected.id)] : myBudgets.items}
                eligibleBudgets={eligibleQuery.data?.items ?? []}
                isRoot={cloudStatus.isRoot}
                userEmail={userEmail}
            />
            {/* History is a tab in here, not a button of its own outside. */}
            <NodeInspectModal key={`nodeinspectmodal:${dlg.key}`} opened={dlg.is('details')}
                onClose={dlg.close} node={dlg.node} resources={resources} initialTab={dlg.tab} />
        </Stack>
    );
}
