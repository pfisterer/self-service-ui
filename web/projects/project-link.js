import { NEW_PROJECT_KINDS, liveAllocations, projectKinds } from './util-project.jsx';
import { AREA_PROJECTS } from './start-link.js';

// linkTarget is where a link to an object (/projects?project=… / ?budget=… / ?node=…) leads: a project in the viewer's own list (mine) to the list of the first area it belongs to that this deployment shows (sections), with ?project= so the card is marked; one of no such area (a LaTeX project from before) to the start page where it lists all projects (sections.all), else to its budget like a project of somebody else; every other node to /admin/budgets/<id> (the budgets under "Verwaltung"); nothing known to the start page.
export function linkTarget({ params, mine = [], resources = [], sections = {} }) {
    const projectId = params.get('project');
    const nodeId = params.get('budget') || params.get('node') || params.get('allocation');
    if (projectId) {
        const own = mine.find(n => n.id === projectId);
        if (own) {
            const kinds = projectKinds(own, resources);
            // A project that holds nothing yet is listed in every area.
            const area = NEW_PROJECT_KINDS.find(a => sections[a] && (kinds.length === 0 || kinds.includes(a)));
            if (area) return `${AREA_PROJECTS[area]}?project=${encodeURIComponent(projectId)}`;
            if (sections.all) return `/?project=${encodeURIComponent(projectId)}`;
        }
        return `/admin/budgets/${encodeURIComponent(projectId)}`;
    }
    if (nodeId) return `/admin/budgets/${encodeURIComponent(nodeId)}`;
    return '/';
}

// linkedPaths are the ways down the budget tree to a linked node, each a list of budget ids from below the root: a budget's or an allocation's parent_path; for a project — which has no parent — the path of every budget paying for it (budget_path, down to that budget), since it is found under each of them. A project no longer paid for is found under the budgets that paid.
export function linkedPaths(node) {
    if (!node) return [];
    if (node.kind === 'project') {
        const live = liveAllocations(node);
        return (live.length > 0 ? live : (node.allocations || [])).map(a => (a.budget_path || [{ id: a.budget_id }]).map(p => p.id));
    }
    return [(node.parent_path || []).map(p => p.id)];
}

// linkedBudgetId is the budget a linked project is shown under: of the budgets paying for it, the first one inside the viewer's tree (a path through one of the budgets drawn at the top, shownIds; 'root' stands for the whole tree), else the first one paying. null for anything but a project, or one nobody pays for.
export function linkedBudgetId(node, shownIds = []) {
    if (node?.kind !== 'project') return null;
    const paths = linkedPaths(node).filter(p => p.length > 0);
    const shown = new Set(shownIds);
    const inTree = paths.find(p => shown.has('root') || p.some(id => shown.has(id)));
    const path = inTree ?? paths[0];
    return path ? path[path.length - 1] : null;
}
