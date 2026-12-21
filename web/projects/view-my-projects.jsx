import { useEffect, useState } from 'react';
import { useSearch } from 'wouter';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowUpDown } from 'lucide-react';
import { useLocalStorage } from '@mantine/hooks';
import { Alert, Group, SegmentedControl, Select, Stack, Text, Title } from '@mantine/core';
import { Loading, LoadError } from '/helper/query-state.jsx';
import { useAuth } from '/providers/auth.jsx';
import { useNodesApi } from './api-nodes.jsx';
import { projectKeys } from './query-keys.js';
import { ProjectsBoard } from './project-tile.jsx';
import { NewProjectButton } from './component-new-project-button.jsx';
import { QuickStartButton } from './component-quick-start.jsx';
import { CreateAnswer, LlmAutoProjectNotice, useLlmAutoProject } from './component-llm-auto-project.jsx';
import { ProjectFormModal } from './modal-project-form.jsx';
import { NodeInspectModal } from './modal-inspect.jsx';
import { CloudsYamlModal } from '/tokens/clouds-yaml-modal.jsx';
import { OpenTofuModal, useOpenTofuSetup } from '/developer/opentofu-setup.jsx';
import { RetireModal } from './modal-retire.jsx';
import { DecisionModal } from './modal-decide.jsx';
import { AllocationModal } from './modal-allocation.jsx';
import { useEndAllocation } from './component-allocations.jsx';
import { useNodeDialog } from './use-node-dialog.jsx';
import { useProjectConfig } from './projects.jsx';
import { useCloudStatus } from './cloud-status.jsx';
import { credentialProjects } from '/storage/eligible.js';
import { useObjectStorageConfig } from '/storage/use-object-storage.js';
import { useTranslation } from 'react-i18next';
import { cloudProjectsEnabled, dnsZonesEnabled, llmEnabled } from '/features.js';
import { useGpuApi } from '/gpu/api-gpu.jsx';
import { useAiAreasVisible } from '/ai-areas.jsx';
import { gpuKeys } from '/gpu/query-keys.js';
import { jobMaxHours, projectHasJobs } from '/gpu/jobs.js';
import { GroupChoices } from '/gpu/group-choice.jsx';
import { COLOR, NEW_PROJECT_KINDS, PROJECT_SORTS, budgetKinds, deletesOnRequest, deletionRequested, getAuthUserEmail, holdsProject, isAvailability, isRetired, kindOfResource, mostSpecificFirst, ownerEmail, projectActions, projectKinds, resourcesOfKinds, sortProjects, pollWhileDeleting } from './util-project.jsx';

// MyProjectsView lists the projects of one area (cloud, workspaces, llm) the signed-in user owns or shares, as tiles or a list, each project with its one dialog (editable where the viewer may change it), and lets them request new ones, propose changes and release finished projects; what the budgets offer is in the tab Ressourcen of each service. Each section of the menu shows its own (see nav-sections.js). A project of several areas appears in each, its tile showing only that area's resources; the dialogs keep the whole project.
export function MyProjectsView({ area = 'cloud' }) {
    const { t } = useTranslation();
    // The order the viewer picked last; anything the browser kept that is no
    // longer an option falls back to the name.
    const [storedSort, setSort] = useLocalStorage({
        key: 'self-service.my-projects.sort',
        defaultValue: PROJECT_SORTS[0],
        getInitialValueInEffect: false,
    });
    const sort = PROJECT_SORTS.includes(storedSort) ? storedSort : PROJECT_SORTS[0];
    const api = useNodesApi();
    const config = useProjectConfig();
    const { user } = useAuth();
    const cloudStatus = useCloudStatus();
    // The state of the personal LLM project (one query, shared with the notice): the LLM page's button offers "just for me" with it, and its answer is shown above the list.
    const llmAuto = useLlmAutoProject({ enabled: area === 'llm' });
    // The object storage (S3), null where it is not offered or the gate storage is closed: the cloud page then also offers a project with object storage alone.
    const objectStorage = useObjectStorageConfig();
    // The new-project dialog: null = closed, otherwise { kind } of the project.
    const [newProject, setNewProject] = useState(null);
    const dlg = useNodeDialog();
    const tofu = useOpenTofuSetup() !== null && cloudProjectsEnabled && dnsZonesEnabled && area === 'cloud';
    // The project a link names (?project=…, from a notification mail via /projects?project=…): its card is marked and scrolled to, and its dialog opens once.
    const linkedProject = new URLSearchParams(useSearch()).get('project');
    const [linkOpened, setLinkOpened] = useState(null);
    // Cards or list, the viewer's choice kept per browser.
    const [view, setView] = useLocalStorage({ key: 'self-service.projects.view', defaultValue: 'cards', getInitialValueInEffect: false });

    // Three lists, one screen. useQueries keeps them independent (a failing
    // eligible-budget lookup does not blank out the projects) while still
    // giving one place to ask "are we still loading".
    // Workspaces: how the build of each project's environment from Git stands (llm-management-api), shown on its card; followed while one builds.
    const gpuApi = useGpuApi();
    const workspaceProjects = useQuery({
        queryKey: gpuKeys.projects(false),
        queryFn: () => gpuApi.listProjects(false),
        enabled: llmEnabled && area === 'workspaces',
        refetchInterval: (q) => ((q.state.data ?? []).some(p => p.image_build?.status === 'building') ? 10 * 1000 : false),
    });
    // The viewer's own running workspaces, to say on a project's tile how many run (the AI service answers 403 to anyone who is no member, so only members ask); followed every 30 s.
    const { workspaces: workspacesArea } = useAiAreasVisible();
    const servers = useQuery({
        queryKey: gpuKeys.servers(),
        queryFn: () => gpuApi.listServers(),
        enabled: llmEnabled && area === 'workspaces' && workspacesArea === 'member',
        refetchInterval: 30 * 1000,
    });
    const envBuildOf = (node) => {
        const p = (workspaceProjects.data ?? []).find(x => x.tree_node === node.id);
        const status = p?.image_build?.status;
        if (!p?.image_git_url || (status !== 'building' && status !== 'failed')) return null;
        return { status, message: p.image_build?.message || '', hasImage: !!p.project_image };
    };

    // Batch jobs: what a project allows ({perPerson, hours}), for the way to its jobs on its tile; null where it allows none.
    const jobsOf = (node) => {
        const p = (workspaceProjects.data ?? []).find(x => x.tree_node === node.id);
        return projectHasJobs(p) ? { perPerson: p.limits.jobs_per_person, hours: jobMaxHours(p) } : null;
    };

    // Starting a workspace: the start page with the project chosen, for a project the AI service knows with an environment to start; the start page says what is missing beyond that.
    const startOf = (node) => {
        const p = (workspaceProjects.data ?? []).find(x => x.tree_node === node.id);
        if (!p?.slug || !(p.profiles ?? []).length || isRetired(node) || deletionRequested(node)) return null;
        return `/servers/start?project=${encodeURIComponent(p.slug)}`;
    };

    // OpenStack credentials (clouds.yaml): the dialog of the tile's button, for the projects the person gets credentials for, where the server offers them. The effective tokens (cache shared with the act-as provider) say which groups the person is in.
    const actAs = useQuery({ queryKey: ['act-as', 'cloud'], queryFn: () => api.getActAs(), enabled: !!api && !!config?.openstackCredentials && area === 'cloud', retry: false, staleTime: 5 * 60 * 1000 });

    const [projectsQuery, myBudgetsQuery, eligibleQuery] = useQueries({
        queries: [
            { queryKey: projectKeys.mine(), queryFn: () => api.listMine(), enabled: !!api, refetchInterval: pollWhileDeleting },
            { queryKey: projectKeys.myBudgets(), queryFn: () => api.listMyBudgets(), enabled: !!api },
            { queryKey: projectKeys.eligibleForMe(), queryFn: () => api.listEligibleForMe(), enabled: !!api },
        ],
    });

    const endAllocation = useEndAllocation();
    // Scroll the linked card into view once the list is there.
    const listed = !!projectsQuery.data;
    useEffect(() => {
        if (!linkedProject || !listed) return;
        document.getElementById(`project-${linkedProject}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    }, [linkedProject, listed]);
    // Giving back one allocation of a project, or extending it without one, is a confirmation, no dialog; everything else opens one.
    const handleAction = (action, node, tab) => {
        if (action === 'allocation-end' || action === 'allocation-end-alone') {
            return endAllocation(node, { holder: holdsProject(node.project, getAuthUserEmail(user)), resources: config?.resources, atEnd: action === 'allocation-end-alone' });
        }
        return dlg.open(action, node, tab);
    };
    // The linked project's dialog, once per link, when the list holds it: the edit dialog for those who may change it, the read-only one for everyone else (as its name on the tile opens).
    const linkedNode = linkedProject ? (projectsQuery.data?.items ?? []).find(n => n.id === linkedProject) ?? null : null;
    // Set while rendering, not in an effect: the dialog's state changes once for the link, in the same pass that first finds the node.
    if (linkedNode && linkOpened !== linkedProject) {
        setLinkOpened(linkedProject);
        const editable = linkedNode.viewer_relation !== 'member' && projectActions(linkedNode, { manager: false, canDelete: deletesOnRequest(config?.retirement) }).change;
        dlg.open(editable ? 'change' : 'details', linkedNode);
    }

    if (!api || !config || projectsQuery.isPending) return <Loading />;
    if (projectsQuery.isError) return <LoadError query={projectsQuery} title={t('projects.myProjects.loadError')} />;

    const resources = config.resources || [];
    const projects = projectsQuery.data ?? { items: [], total: 0 };
    const cloudsIds = new Set(config.openstackCredentials && area === 'cloud'
        ? credentialProjects(projects.items, getAuthUserEmail(user), resources, actAs.data?.effective_tokens).map(p => p.id) : []);
    const cloudsOf = (node) => cloudsIds.has(node.id);
    // OpenTofu beside the clouds.yaml (the tile's "CLI" menu), where it can be set up: projects and DNS on, both public API addresses known.
    // The projects of this area. One that holds nothing yet belongs to every
    // area, so it never goes missing.
    const kinds = [area];
    const ofKind = (n) => projectKinds(n, resources).length === 0 || projectKinds(n, resources).includes(area);
    const shown = projects.items.filter(ofKind);
    const areaResources = resourcesOfKinds(resources, kinds);
    const myBudgets = myBudgetsQuery.data?.items ?? [];
    const eligibleBudgets = eligibleQuery.data?.items ?? [];
    // A project can be started where a budget in reach offers the area: one the
    // viewer manages or may request from.
    // The kinds a new project may be of here: never LaTeX (NEW_PROJECT_KINDS), whose access comes from the budgets; its projects from before show under "Alle".
    const newKinds = kinds.filter(k => NEW_PROJECT_KINDS.includes(k));
    const offersArea = (b) => budgetKinds(b, resources).some(k => newKinds.includes(k));
    const availableKinds = newKinds.filter(k => [...myBudgets, ...eligibleBudgets].some(b => budgetKinds(b, resources).includes(k)));
    // The list also holds projects the viewer only administers. What counts
    // against a per-person share is what they OWN — the server sums by owner —
    // so only those go into the arithmetic below.
    const me = getAuthUserEmail(user).toLowerCase();
    const ownProjects = projects.items.filter(n => ownerEmail(n).toLowerCase() === me);
    // The list also holds projects the viewer only works in, as an authorized user (viewer_relation member): shown after the others, read-only.
    const memberOnly = (n) => n.viewer_relation === 'member';
    const canRequest = myBudgets.length > 0 || eligibleBudgets.length > 0;
    // LLM page: the personal LLM project is offered (none yet, budgets give tokens at once). Without projects the notice says so and the button, next to it, only opens the dialog; with projects there is no notice and the one button asks "just for me" (this) or "for a group" (the dialog).
    const llmOffer = area === 'llm' && !!llmAuto.state?.offer && !llmAuto.state.project;
    const noticeOffers = llmOffer && shown.length === 0;
    const llmChoices = llmOffer && shown.length > 0 ? [
        { id: 'mine', label: t(llmAuto.state.declined ? 'projects.llmAutoProject.choiceMineDeclined' : 'projects.llmAutoProject.choiceMine'), hint: t('projects.llmAutoProject.choiceMineHint'), onClick: llmAuto.create, loading: llmAuto.busy },
        { id: 'group', label: t('projects.llmAutoProject.choiceGroup'), hint: t('projects.llmAutoProject.choiceGroupHint'), onClick: () => setNewProject({ kind: 'llm' }) },
    ] : null;
    // Cloud page with object storage (a resource marked object_storage, the gate storage open): the button asks "with virtual machines" (the dialog as before) or "object storage only" (the dialog with object storage alone). Without a budget offering cloud the plain button stays, disabled with its reason.
    const cloudChoices = area === 'cloud' && objectStorage && availableKinds.includes('cloud') && areaResources.some(r => r.object_storage) ? [
        { id: 'vms', label: t('projects.kind.cloudChoiceVms'), hint: t('projects.kind.cloudChoiceVmsHint'), onClick: () => setNewProject({ kind: 'cloud' }) },
        { id: 'object', label: t('projects.kind.cloudChoiceObjectStorage'), hint: t('projects.kind.cloudChoiceObjectStorageHint'), onClick: () => setNewProject({ kind: 'cloud', objectStorageOnly: true }) },
    ] : null;
    // The offers are what the user may REQUEST from (eligible-for-me: those naming them in eligible_requesters), also where they manage the budget as well: a root admin manages every budget, and leaving those out left nothing. A sub-budget, though, a manager creates directly, so the budgets they manage are no target of a request for one.
    const managedIds = new Set(myBudgets.map(b => b.id));
    const offers = mostSpecificFirst(eligibleBudgets).filter(offersArea);

    // Own projects first, then the ones administered with others, then those the viewer is a member of.
    const ordered = [
        ...sortProjects(ownProjects.filter(ofKind), sort),
        ...sortProjects(shown.filter(n => !ownProjects.includes(n) && !memberOnly(n)), sort),
        ...sortProjects(shown.filter(n => !ownProjects.includes(n) && memberOnly(n)), sort),
    ];
    // What a tile needs of a project.
    const slugOf = (node) => (workspaceProjects.data ?? []).find(x => x.tree_node === node.id)?.slug;
    // The viewer's own running workspaces of a project, with the way to them (the active workspaces filtered by the project); null where none runs.
    const activeOf = (node) => {
        const slug = slugOf(node);
        const count = slug ? (servers.data ?? []).filter(s => s.project === slug).length : 0;
        return count > 0 ? { count, href: `/workspaces/servers?project=${encodeURIComponent(slug)}` } : null;
    };
    const tileCtx = (node) => ({
        // allResources: what the page's filter leaves out still counts for actions that are about another kind ("Modelle und Grenzen" on a cloud project that also has LLM resources).
        resources: areaResources, allResources: resources, filter: area, perspective: memberOnly(node) ? 'member' : 'owner', start: startOf(node), envBuild: envBuildOf(node),
        active: activeOf(node),
        clouds: cloudsOf(node),
        tofu,
        jobsHref: jobsOf(node) && slugOf(node) ? `/workspaces/jobs?project=${encodeURIComponent(slugOf(node))}` : null,
        managedIds, isRoot: cloudStatus.isRoot,
    });

    return (
        <Stack>
            <Stack gap="xs">
                {/* One row: the heading, the order, and the way to a new one at its end. */}
                <Group justify="space-between" align="center" gap="sm">
                    <Title order={3}>{t('projects.v2.heading_service')}</Title>
                    <Group gap="sm" align="center" ml="auto">
                        <SegmentedControl size="xs" value={view} onChange={setView} aria-label={t('projects.v2.viewLabel')}
                            data={[{ value: 'cards', label: t('projects.v2.viewCards') }, { value: 'list', label: t('projects.v2.viewList') }]} />
                        {shown.length > 1 && (
                            <Select
                                size="xs"
                                w={190}
                                aria-label={t('projects.myProjects.sortLabel')}
                                leftSection={<ArrowUpDown size={14} />}
                                data={PROJECT_SORTS.map(k => ({ value: k, label: t(`projects.myProjects.sort_${k}`) }))}
                                value={sort}
                                onChange={v => v && setSort(v)}
                                allowDeselect={false}
                            />
                        )}
                        {/* The quick start of one area, as under "Meine Ressourcen": everything the budgets in reach give at once, in one project. Never on the LLM page: its way to a first project is the personal LLM project (the notice below without projects, the entry "Nur für mich" of the button with projects), and a quick start next to it only confused (and flickered while the query loaded). */}
                        {area !== 'llm' && newKinds.length > 0 && (
                            <QuickStartButton area={area} budgets={offers} myProjects={ownProjects} deleting={ownProjects.some(n => ofKind(n) && deletionRequested(n))}
                                scope={areaResources.filter(r => kindOfResource(r) === area && !isAvailability(r))} />
                        )}
                        {newKinds.length > 0 && (
                            <NewProjectButton variant={noticeOffers ? 'default' : 'filled'} choices={llmChoices ?? cloudChoices} kinds={newKinds} available={availableKinds} label={t(`projects.kind.${area}Project`)} onPick={(k) => setNewProject({ kind: k })} />
                        )}
                    </Group>
                </Group>

            {/* One person's own projects fit in one request. If that ever stops
                being true, say it — a missing project is worse than a long list. */}
            {projects.items.length < projects.total && (
                <Alert color={COLOR.attention} variant="light">
                    {t('projects.myProjects.shown', { shown: projects.items.length, total: projects.total })}
                </Alert>
            )}

            {shown.length === 0 && (
                canRequest ? (
                    <Alert color={COLOR.info} variant="light">
                        {t('projects.myProjects.noneCanRequest')}
                    </Alert>
                ) : (
                    <Alert color={COLOR.attention} variant="light">
                        {t('projects.myProjects.none')}
                    </Alert>
                )
            )}

            {/* LLM without projects: the personal LLM project — the button that creates it while budgets give tokens at once (undoing a decline first), or the switch that undoes a decline. With projects the button of the header offers it instead, and what a create got back is shown here (also after the notice's own create, whose notice goes away with the first project). */}
            {area === 'llm' && shown.length === 0 && <LlmAutoProjectNotice auto={llmAuto} />}
            {area === 'llm' && shown.length > 0 && (llmAuto.answer || llmAuto.error) && (
                llmAuto.answer ? <CreateAnswer answer={llmAuto.answer} onDismiss={llmAuto.dismiss} /> : <Alert color={COLOR.negative} variant="light" withCloseButton onClose={llmAuto.dismiss} closeButtonLabel={t('projects.llmAutoProject.close')}>{llmAuto.error}</Alert>
            )}

            {/* Workspaces: projects where the person chooses a group themself right now, above the cards, so it is not missed. */}
            {area === 'workspaces' && <GroupChoices projects={workspaceProjects.data} />}

            <ProjectsBoard nodes={ordered} ctxOf={tileCtx} view={view} onAction={handleAction} marked={linkedProject} />
            </Stack>

            {/* ── Dialogs (one instance per view) ────────────────────────── */}
            <ProjectFormModal
                key={newProject === null ? 'new-closed' : `new:${newProject.kind}${newProject.objectStorageOnly ? ':object' : ''}`}
                opened={newProject !== null}
                onClose={() => setNewProject(null)}
                resources={resources}
                roles={config.roles}
                myBudgets={myBudgets}
                eligibleBudgets={eligibleBudgets}
                myProjects={ownProjects}
                isRoot={cloudStatus.isRoot}
                // A budget raised from the dialog: the lists follow by themselves (tree()), the header badge by hand.
                onBudgetChanged={cloudStatus.refresh}
                initialKind={newProject?.kind ?? null}
                objectStorageOnly={!!newProject?.objectStorageOnly}
            />
            {/* The budgets go in here too: they are how the dialog knows what
                the project's budget approves on its own. */}
            <ProjectFormModal
                key={`change:${dlg.key}`}
                opened={dlg.is('change')}
                onClose={dlg.close}
                resources={resources}
                roles={config.roles}
                node={dlg.node}
                myBudgets={myBudgets}
                eligibleBudgets={eligibleBudgets}
                myProjects={ownProjects}
                isRoot={cloudStatus.isRoot}
                // A budget raised from the dialog: the lists follow by themselves (tree()), the header badge by hand.
                onBudgetChanged={cloudStatus.refresh}
                initialTab={dlg.tab}
            />
            {/* The read-only form of the project's dialog, for those who may not change it. */}
            <NodeInspectModal key={`details:${dlg.key}`} opened={dlg.is('details')} onClose={dlg.close} node={dlg.node} resources={resources} initialTab={dlg.tab} />
            {/* The clouds.yaml of one project, made right here. */}
            <CloudsYamlModal key={`clouds:${dlg.key}`} project={dlg.is('clouds') ? dlg.node : null} onClose={dlg.close} />
            {/* OpenTofu from the tile's "CLI" menu: the dialog of the card on /developer. */}
            {tofu && <OpenTofuModal key={`opentofu:${dlg.key}`} opened={dlg.is('opentofu')} onClose={dlg.close} />}
            <RetireModal key={`retire:${dlg.key}`} opened={dlg.is('release') || dlg.is('delete-for-good')}
                mode={dlg.is('delete-for-good') ? 'delete' : 'release'} onClose={dlg.close} node={dlg.node} />
            {/* What each budget pays for a project: change it, give it back, or ask another budget for more. */}
            <AllocationModal
                key={`allocations:${dlg.key}:${dlg.tab ?? ''}`}
                opened={dlg.is('allocations')}
                onClose={dlg.close}
                onDone={cloudStatus.refresh}
                project={dlg.is('allocations') ? dlg.node : null}
                initial={dlg.tab}
                resources={resources}
                myBudgets={myBudgets}
                eligibleBudgets={eligibleBudgets}
                myProjects={ownProjects}
                isRoot={cloudStatus.isRoot}
                userEmail={getAuthUserEmail(user)}
            />
            {/* A holder who also manages one of the paying budgets decides on its allocation here too. */}
            <DecisionModal key={`decide:${dlg.key}`} opened={dlg.is('decide')} onClose={dlg.close} onDone={cloudStatus.refresh}
                resources={resources} node={dlg.node} myBudgets={myBudgets} isRoot={cloudStatus.isRoot}
                // A budget raised from the dialog: the lists follow by themselves (tree()), the header badge by hand.
                onBudgetChanged={cloudStatus.refresh} />
        </Stack>
    );
}
