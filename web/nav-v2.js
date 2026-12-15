// The navigation of the new layout (gate ui-v2), as plain data so it can be tested without React: at most six entries at the top, one per service, Start only through the logo.
//
//   Cloud                Projekte
//   Workspaces           Projekte, then its tools: servers, batch jobs, usage
//   Sprachmodelle        Projekte, then its tools: overview, available models, keys, usage
//   LaTeX                the access to Overleaf, only with access
//   DNS und Zertifikate  zones, TLS certificates
//   Verwaltung           what few people need: budgets, groups, the zones' administration, and for admins the fleets, the models and the root admin
//
// Every service starts with its own "Projekte"; the project lists are no longer one page with filters. Who sees what follows the same conditions as the classic navigation (nav.jsx): an entry nobody may use there is left out here too. A section without items is left out.

// PROJECT_FILTERS and OFFERS_PATH are the addresses of the previous layout, still used by projects.jsx until the project lists move.
export const PROJECT_FILTERS = [
    { kind: 'all', path: '/projects/all' },
    { kind: 'cloud', path: '/projects/cloud' },
    { kind: 'workspaces', path: '/projects/workspaces' },
    { kind: 'llm', path: '/projects/llm' },
];

export const OFFERS_PATH = '/projects/offers';
// LATEX_ACCESS_PATH is the access to Overleaf, the only LaTeX page: LaTeX is no project kind, the access comes from the budgets.
export const LATEX_ACCESS_PATH = '/latex/access';
export const TLS_PATH = '/dyndns/tls';
// DNS_ADMIN_PATH is the zones' administration in the new layout: under "Verwaltung", with the other things few people need.
export const DNS_ADMIN_PATH = '/admin/dns/administration';

// navSectionsV2 returns the sections (id, label, base, href, items, dot) for the viewer. ctx holds what nav.jsx knows about them: which services exist (cloudProjects, dnsZones, latex for the access to Overleaf), the AI areas (workspaces and llmArea: 'member', 'offer' or false; llm: isAdmin, isFleetAdmin), the cloud status (isRoot, pending, hasBudgets, canRequestBudgets), DNS (hasPolicy, adminEvents, ownEvents) and groups (groupsVisible).
export function navSectionsV2(t, ctx) {
    const {
        cloudProjects = false, dnsZones = false, latex = false, workspaces = false, llmArea = false, llm = {},
        isRoot = false, pending = 0, hasBudgets = false, canRequestBudgets = false,
        hasPolicy = false, adminEvents = 0, ownEvents = 0, groupsVisible = false,
    } = ctx || {};
    const projects = { label: t('nav.projects') };
    const sections = [
        cloudProjects && {
            id: 'cloud',
            label: t('nav.cloud'),
            base: '/cloud',
            items: [{ ...projects, href: '/cloud/projects' }],
        },
        workspaces && {
            id: 'workspaces',
            label: t('nav.workspaces'),
            base: '/workspaces',
            items: [
                cloudProjects && { ...projects, href: '/workspaces/projects' },
                // An offer is only the way to a project; the tools are for members.
                ...(workspaces === 'member' ? [
                    { label: t('nav.gpuServers'), href: '/workspaces/servers' },
                    { label: t('nav.gpuJobs'), href: '/workspaces/jobs' },
                    { label: t('nav.gpuUsage'), href: '/workspaces/usage' },
                ] : []),
            ].filter(Boolean),
        },
        llmArea && {
            id: 'llm',
            label: t('nav.llm'),
            base: '/llm',
            items: [
                cloudProjects && { ...projects, href: '/llm/projects' },
                ...(llmArea === 'member' ? [
                    { label: t('nav.llmOverview'), href: '/llm/overview' },
                    { label: t('nav.llmAvailable'), href: '/llm/available' },
                    { label: t('nav.llmKeys'), href: '/llm/keys' },
                    { label: t('nav.llmUsage'), href: '/llm/usage' },
                ] : []),
            ].filter(Boolean),
        },
        latex && {
            id: 'latex',
            label: t('nav.latex'),
            base: '/latex',
            items: [{ label: t('nav.latexAccess'), href: LATEX_ACCESS_PATH }],
        },
        dnsZones && {
            id: 'dyndns',
            label: t('nav.v2.dns'),
            base: '/dyndns',
            dot: ownEvents > 0,
            items: [
                { label: t('nav.zoneManagement'), href: '/dyndns/zones', dot: ownEvents > 0 },
                { label: t('nav.v2.tls'), href: TLS_PATH },
            ],
        },
        {
            id: 'admin',
            label: t('nav.v2.admin'),
            base: '/admin',
            dot: pending > 0 || (hasPolicy && adminEvents > 0),
            items: [
                cloudProjects && (hasBudgets || canRequestBudgets || isRoot) && { label: t('nav.budgets'), href: '/admin/budgets', dot: pending > 0 },
                groupsVisible && { label: t('nav.groups'), href: '/admin/groups' },
                workspaces === 'member' && llm.isAdmin && { label: t('nav.gpuFleet'), href: '/admin/workspaces/gpus' },
                llmArea === 'member' && llm.isFleetAdmin && { label: t('nav.llmFleet'), href: '/admin/llm/fleet' },
                llmArea === 'member' && llm.isAdmin && { label: t('nav.llmModels'), href: '/admin/llm/models' },
                dnsZones && hasPolicy && { label: t('nav.v2.dnsAdmin'), href: DNS_ADMIN_PATH, dot: adminEvents > 0 },
                cloudProjects && isRoot && { label: t('nav.rootAdmin'), href: '/admin/budgets/admin' },
            ].filter(Boolean),
        },
    ];
    return sections.filter(s => s && s.items.length > 0).map(s => ({ ...s, href: s.items[0].href }));
}

// The addresses of the classic layout and where they live in the new one. Old links (bookmarks, mails, the guides on the homepage) keep working: legacyRedirect sends them on.
const MOVED = [
    // [old prefix, new prefix, exact]: exact only moves the address itself, not what is below it.
    ['/projects/cloud', '/cloud/projects', false],
    ['/projects/workspaces', '/workspaces/projects', false],
    ['/projects/llm', '/llm/projects', false],
    ['/projects/all', '/', true],
    ['/projects/offers', '/', true],
    ['/workspaces/gpus', '/admin/workspaces/gpus', false],
    ['/llm/fleet', '/admin/llm/fleet', false],
    ['/llm/models', '/admin/llm/models', false],
    ['/budgets', '/admin/budgets', false],
    ['/groups', '/admin/groups', false],
    ['/dyndns/administration', '/admin/dns/administration', false],
];

// The addresses of the LaTeX projects, of the classic layout and of the new one before LaTeX stopped being a project kind. A link naming a project (?project=, from a notification mail) goes to Start, which lists the projects of every kind; anything else under /projects/latex to the access to Overleaf. /latex itself and below stays.
const LATEX = ['/latex', '/projects/latex'];

// legacyRedirect returns where an address of the classic layout lives in the new one (with its query, e.g. ?project= from a notification mail), or null when it stays where it is.
export function legacyRedirect(path, search = '') {
    const clean = (path || '/').replace(/\/+$/, '') || '/';
    const query = search ? (search.startsWith('?') ? search : `?${search}`) : '';
    if (LATEX.some(from => clean === from || clean.startsWith(from + '/'))) {
        if (new URLSearchParams(query).has('project')) return `/${query}`;
        return clean === '/latex' || clean.startsWith('/latex/') ? null : LATEX_ACCESS_PATH;
    }
    for (const [from, to, exact] of MOVED) {
        if (clean === from || (!exact && clean.startsWith(from + '/'))) {
            // A target of '/' keeps only the query, without a second slash.
            return to === '/' ? `/${query}` : to + clean.slice(from.length) + query;
        }
    }
    return null;
}

// subNavRuns splits the items of a section into runs: consecutive items with the same `group` form one run, every other item a run of its own. An item marked `apart` starts its run behind a divider.
export function subNavRuns(items) {
    const runs = [];
    for (const item of items) {
        const last = runs[runs.length - 1];
        if (item.group && last?.group === item.group && !item.apart) last.items.push(item);
        else runs.push({ group: item.group, apart: !!item.apart, items: [item] });
    }
    return runs;
}
