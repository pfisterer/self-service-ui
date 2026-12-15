import { createContext, useContext, useEffect, useRef, lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Route, Switch, useRoute, useSearch, Redirect } from 'wouter';
import { Container, Stack } from '@mantine/core';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { useNodesApi } from './api-nodes.jsx';
import { projectKeys } from './query-keys.js';
import { ErrorBoundary } from '/helper/error-boundary.jsx';
import { Loading } from '/helper/query-state.jsx';
import { TokenLabelProvider } from './token-labels.jsx';
import { useCloudStatus } from './cloud-status.jsx';
import { cloudProjectsEnabled } from '/features.js';

import { MyProjectsView } from './view-my-projects.jsx';
import { OffersView } from './view-offers.jsx';
import { StartView } from './view-start.jsx';
import { ProjectLink } from './view-project-link.jsx';
import { MyBudgetsView } from './view-my-budgets.jsx';
import { RootAdminView } from './root-admin-view.jsx';
import { ApiTokens } from '/tokens/api-tokens.jsx';
import { AssistantPanel } from './component-assistant.jsx';

// Swagger UI is ~1 MB — load it only when the API-doc route is opened. Same
// component as the dyndns section's, pointed at the other API.
const CloudProjectsApiSwagger = lazy(() =>
    import('/swagger/swagger.jsx').then(m => ({ default: m.CloudProjectsApiSwagger })));

// ProjectConfigContext distributes /v1/config (resource definitions, OpenStack
// roles, dev users) to every view below.
export const ProjectConfigContext = createContext(null);
export function useProjectConfig() {
    return useContext(ProjectConfigContext);
}

const EMPTY_CONFIG = { resources: [], roles: [] };

// ProjectsShell gives the views of the budget tree what they share: /v1/config
// (resource definitions, OpenStack roles) through ProjectConfigContext, the token
// labels, and an error boundary per page. Every section that shows projects or
// budgets (Cloud, Workspaces, LLM, Budgets) renders its pages inside one.
export function ProjectsShell({ page, children }) {
    const { t } = useTranslation();
    const api = useNodesApi();

    // Through the facade like everything else, and cached: the config is asked
    // for by several views. A failure falls back to empty lists rather than
    // blocking the section — the views degrade to "nothing configured".
    const configQuery = useQuery({
        queryKey: projectKeys.config(),
        queryFn: () => api.getConfig(),
        enabled: !!api,
        retry: false,
    });
    const projectConfig = api
        ? (configQuery.isPending ? null : (configQuery.data ?? EMPTY_CONFIG))
        : null;

    return (
        <ProjectConfigContext.Provider value={projectConfig}>
            {/* Group labels are resolved once per token and shared by every view
                below, so moving between pages does not look them up again. */}
            <TokenLabelProvider>
            <Container size="xl" py="md">
                {/* The assistant (only where /v1/config says it is set up), outside the per-page boundary so its conversation survives moving between pages, inside one of its own. */}
                <ErrorBoundary title={t('projects.shell.renderErrorTitle')} message={t('projects.shell.renderErrorMessage')}>
                    <AssistantPanel />
                </ErrorBoundary>
                {/* Per-page boundary: a render crash in one page keeps the
                    navigation usable, and moving to another page (key change)
                    auto-resets it. */}
                <ErrorBoundary
                    key={page}
                    title={t('projects.shell.renderErrorTitle')}
                    message={t('projects.shell.renderErrorMessage')}
                >
                    <Suspense fallback={<div style={{ padding: '2rem' }}>{t('projects.actions.loading')}</div>}>
                        {children}
                    </Suspense>
                </ErrorBoundary>
            </Container>
            </TokenLabelProvider>
        </ProjectConfigContext.Provider>
    );
}

// MyResources: "Meine Ressourcen" under the anchor id the service pages link to (~/#my-resources).
export function MyResources() {
    // Arriving from a service page via ~/#my-resources: the browser does not scroll to the anchor by itself after a client-side navigation, and the element only has its height once the offers are loaded. So once on mount, when the URL hash is #my-resources, scroll as soon as no query is in flight; the page itself has no link to its own anchor.
    const fetching = useIsFetching();
    const scrolled = useRef(false);
    useEffect(() => {
        if (scrolled.current || fetching > 0 || window.location.hash !== '#my-resources') return;
        scrolled.current = true;
        document.getElementById('my-resources')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }, [fetching]);
    return <div id="my-resources"><OffersView /></div>;
}

// StartProjects (start page of the new layout, for whoever has a project): all projects, and below them "Meine Ressourcen", the anchor ~/#my-resources the service pages link to.
export function StartProjects() {
    return (
        <ProjectsShell page="start">
            <Stack gap="xl">
                <MyProjectsView area="all" v2 />
                <MyResources />
            </Stack>
        </ProjectsShell>
    );
}

// AreaProjects is the project list of one area, for the sections Workspaces and LLM (mounted there under /projects). The new layout (gate ui-v2) shows the list with tiles and the side panel.
export function AreaProjects({ area }) {
    const { uiV2, ready } = useCloudStatus();
    // Until the gate is known the list must not mount: it would start classic and flip to the new layout on the same instance, so ?project= would never open the side panel (its initial state is read once).
    return <ProjectsShell page={`projects-${area}`}>{cloudProjectsEnabled && !ready ? <Loading /> : <MyProjectsView area={area} v2={uiV2} />}</ProjectsShell>;
}

// CloudSection (/cloud): the cloud projects, the API tokens of this API and its documentation.
export function CloudSection() {
    const { uiV2, ready } = useCloudStatus();
    const [matchTokens] = useRoute('/tokens');
    const [matchApiDoc] = useRoute('/api-doc');
    return (
        <ProjectsShell page={matchTokens ? 'tokens' : matchApiDoc ? 'api-doc' : 'projects'}>
            <Switch>
                <Route path="/projects">{cloudProjectsEnabled && !ready ? <Loading /> : <MyProjectsView area="cloud" v2={uiV2} />}</Route>
                <Route path="/tokens"><ApiTokens scope="projects" /></Route>
                <Route path="/api-doc" component={CloudProjectsApiSwagger} />
                <Route><Redirect to="/projects" replace /></Route>
            </Switch>
        </ProjectsShell>
    );
}

// BudgetsSection (/budgets): the budgets the user manages, and the root admin pages.
export function BudgetsSection() {
    const { isRoot, ready } = useCloudStatus();
    const [matchAdmin] = useRoute('/admin/:page?');
    return (
        <ProjectsShell page={matchAdmin ? 'admin' : 'budgets'}>
            <Switch>
                {/* Before the budget id: "admin" is no budget. Registered for
                    root admins only, and only once that is KNOWN: isRoot starts
                    false on every page load, and acting on behalf of somebody
                    turns it false from the page the admin stood on. */}
                {isRoot ? <Route path="/admin/:page?" component={RootAdminView} /> : null}
                {!ready && <Route path="/admin/:page?"><Loading size="sm" /></Route>}
                <Route path="/:id?" component={MyBudgetsView} />
            </Switch>
        </ProjectsShell>
    );
}

// ProjectsStart (/projects): the start page that gets somebody a project of an area
// (/projects/start?for=…, linked from the other services), and the address of a single object (/projects?project=…, the links in notification mails), which ProjectLink sends on to where the viewer sees it.
export function ProjectsStart() {
    const { uiV2, ready } = useCloudStatus();
    const search = useSearch();
    const [matchKind, kindParams] = useRoute('/:kind');
    if (uiV2) {
        return (
            <ProjectsShell page={matchKind ? kindParams.kind : 'start'}>
                <Switch>
                    <Route path="/start" component={StartView} />
                    {/* /projects with a link's query (?project=…) finds the object; without one it is the start page, where all projects are. */}
                    <Route path="/">{search ? <ProjectLink /> : <Redirect to="~/" replace />}</Route>
                    <Route component={ProjectLink} />
                </Switch>
            </ProjectsShell>
        );
    }
    return (
        <ProjectsShell page="start">
            <Switch>
                <Route path="/start" component={StartView} />
                {/* Until the gate is known, uiV2 is false because nothing has been asked yet: a reload on a project page of the new layout (/projects/cloud, /projects/all, …) lands here first, and ProjectLink without a query would send it to the start page for good. So it waits; only a gate known to be off leaves the classic layout's catch-all to decide. */}
                <Route>{ready ? <ProjectLink /> : <Loading />}</Route>
            </Switch>
        </ProjectsShell>
    );
}
