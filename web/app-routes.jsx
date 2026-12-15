import { lazy, Suspense } from 'react';
import { Route, Switch, useLocation } from 'wouter';
import { useTranslation } from 'react-i18next';
import { Container, Paper } from '@mantine/core';
import { cloudProjectsEnabled, dnsZonesEnabled, llmEnabled, notificationsEnabled } from '/features.js';
import { Home } from '/home/home.jsx';
import { Developer } from '/developer/developer.jsx';
import { ErrorBoundary } from '/helper/error-boundary.jsx';

// The routes of the whole app, in a module of their own (not in index.jsx, which renders on import) so a test can mount them as the browser does.

// Route-level code splitting: the projects and dyndns trees (swagger-ui lives
// inside the latter) load as separate chunks only when their route is visited.
const CloudSection = lazy(() =>
    import('./projects/projects.jsx').then(m => ({ default: m.CloudSection })));
const ProjectsStart = lazy(() =>
    import('./projects/projects.jsx').then(m => ({ default: m.ProjectsStart })));
const DynamicDnsManagement = lazy(() =>
    import('./dyndns/dyndns-routes.jsx').then(m => ({ default: m.DynamicDnsManagement })));
// Lazy for the same reason, and one reason more: this page touches BOTH section
// facades, so eagerly importing it would pull every operation of both SDKs into
// the main bundle.
const LlmManagement = lazy(() =>
    import('./llm/llm-routes.jsx').then(m => ({ default: m.LlmManagement })));
const GpuManagement = lazy(() =>
    import('./gpu/gpu-routes.jsx').then(m => ({ default: m.GpuManagement })));
const AdminSection = lazy(() =>
    import('./admin-routes.jsx').then(m => ({ default: m.AdminSection })));
const LatexSection = lazy(() =>
    import('./latex-section.jsx').then(m => ({ default: m.LatexSection })));
const NotificationSettings = lazy(() =>
    import('./notifications/settings.jsx').then(m => ({ default: m.NotificationSettings })));

export function AppRoutes() {
    const [location] = useLocation();

    // Whether the Cloud Projects section exists at all. This used to be implied
    // by "did the API client finish loading" — with the client bundled at build
    // time that side effect is gone, so the gate has to be stated. Getting it
    // wrong would open the section on an environment that deliberately hides it
    // (production sets no cloudResourcesBaseUrl). nav.jsx reads the same thing.
    // (see /features.js — the same flag nav.jsx and the projects API read)

    // Reset the error boundary only when switching between top-level sections
    // (/, /dyndns, /projects) — NOT on every sub-navigation. Keying on the full
    // location remounted the entire route subtree on each tab/zone switch, which
    // refetched everything (zone list + zone + tokens) and made the page collapse
    // and the footer jump. The first path segment is stable across sub-routes.
    const section = '/' + (location.split('/')[1] || '');

    return (
        <Suspense fallback={<Loading />}>
            <ErrorBoundary key={section}>
                <Switch>
                    <Route path="/" component={Home} />
                    {dnsZonesEnabled && <Route path="/dyndns" component={DynamicDnsManagement} nest />}
                    {cloudProjectsEnabled && <Route path="/cloud" component={CloudSection} nest />}
                    {/* LaTeX is no project kind: access to Overleaf comes from the budgets, on a page of its own (/latex/access). */}
                    {cloudProjectsEnabled && <Route path="/latex" component={LatexSection} nest />}
                    {/* The start page for a project of an area (/projects/start?for=…). */}
                    {cloudProjectsEnabled && <Route path="/projects" component={ProjectsStart} nest />}
                    {llmEnabled && <Route path="/llm" component={LlmManagement} nest />}
                    {llmEnabled && <Route path="/workspaces" component={GpuManagement} nest />}
                    {/* "Verwaltung": budgets, groups, fleets and models below one address. */}
                    <Route path="/admin" component={AdminSection} nest />
                    {notificationsEnabled && <Route path="/settings/notifications" component={NotificationSettings} />}
                    <Route path="/developer" component={Developer} />
                    <Route component={NotFound} />
                </Switch>
            </ErrorBoundary>
        </Suspense>
    );
}

// Shown while a section's chunk is still loading — see AppRoutes.
function Loading() {
    const { t } = useTranslation();
    return <Container size="md" py="xl">{t('app.loading')}</Container>;
}

function NotFound() {
    const { t } = useTranslation();
    return (
        <Container size="md">
            <Paper p="lg" withBorder>{t('app.notFound')}</Paper>
        </Container>
    );
}
