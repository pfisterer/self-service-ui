// The navigation, as plain data so it can be tested without React: at most six entries at the top, one per service, Start only through the logo.
//
//   Cloud                Projekte, Ressourcen, Objektspeicher (only where the server has object storage)
//   Workspaces           Projekte, Ressourcen, then its tools: servers, batch jobs, usage
//   Sprachmodelle        Projekte, Ressourcen, then its tools: overview, available models, keys, usage
//   LaTeX                the access to Overleaf, only with access
//   DNS und Zertifikate  zones, TLS certificates
//   Verwaltung           what few people need: budgets, groups, the zones' administration, and for admins the fleets, the models and the root admin
//
// Every service starts with its own "Projekte", followed by its "Ressourcen". An entry the viewer may not use is left out, and so is a section without items.

// LATEX_ACCESS_PATH is the access to Overleaf, the only LaTeX page: LaTeX is no project kind, the access comes from the budgets.
export const LATEX_ACCESS_PATH = '/latex/access';
export const TLS_PATH = '/dyndns/tls';
// DNS_ADMIN_PATH is the zones' administration: under "Verwaltung", with the other things few people need.
export const DNS_ADMIN_PATH = '/admin/dns/administration';

// navSections returns the sections (id, label, base, href, items, dot) for the viewer. ctx holds what nav.jsx knows about them: which services exist (cloudProjects, objectStorage for the S3 page of Cloud, dnsZones, latex for the access to Overleaf), the AI areas (workspaces and llmArea: 'member', 'offer' or false; llm: isAdmin, isFleetAdmin), the cloud status (isRoot, pending, hasBudgets, canRequestBudgets), DNS (hasPolicy, adminEvents, ownEvents) and groups (groupsVisible).
export function navSections(t, ctx) {
    const {
        cloudProjects = false, objectStorage = false, dnsZones = false, latex = false, workspaces = false, llmArea = false, llm = {},
        isRoot = false, pending = 0, hasBudgets = false, canRequestBudgets = false,
        hasPolicy = false, adminEvents = 0, ownEvents = 0, groupsVisible = false,
    } = ctx || {};
    const projects = { label: t('nav.projects') };
    // Ressourcen: what one can get for new projects, the service's card of "Meine Ressourcen"; there where there are projects.
    const resources = (id) => ({ label: t('nav.resources'), href: `/${id}/resources` });
    const sections = [
        cloudProjects && {
            id: 'cloud',
            label: t('nav.cloud'),
            base: '/cloud',
            items: [{ ...projects, href: '/cloud/projects' }, resources('cloud'), objectStorage && { label: t('nav.storage'), href: '/cloud/storage' }].filter(Boolean),
        },
        workspaces && {
            id: 'workspaces',
            label: t('nav.workspaces'),
            base: '/workspaces',
            items: [
                ...(cloudProjects ? [{ ...projects, href: '/workspaces/projects' }, resources('workspaces')] : []),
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
                ...(cloudProjects ? [{ ...projects, href: '/llm/projects' }, resources('llm')] : []),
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
