import '@mantine/core/styles.css';
import '@mantine/dates/styles.css';
import '@mantine/dropzone/styles.css';
import './app.css';

import { createRoot } from 'react-dom/client';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Router } from 'wouter';

import { cloudProjectsEnabled, runningVersion } from '/features.js';
// Imported for its side effect: initialising i18next before the first render,
// so nothing flashes in one language and settles in another.
import '/i18n/index.js';
import { useTranslation } from 'react-i18next';
import { DatesProvider } from '@mantine/dates';
import { MantineProvider, AppShell, v8CssVariablesResolver } from '@mantine/core';
import { Container, Paper, Box, Center, Stack, Title, Text, Button, ThemeIcon } from '@mantine/core';
import { LogIn } from 'lucide-react';

import { DynDnsConfigProvider } from '/providers/dyndns-config.jsx';
import { CloudConfigProvider } from '/providers/cloud-config.jsx';
import { useAuth, AuthProvider } from '/providers/auth.jsx';
import { ActAsProvider } from '/providers/act-as.jsx';
import { ActAsBanner } from '/act-as-controls.jsx';
import { SessionProvider } from '/providers/session.jsx';
import { ErrorModalProvider } from '/providers/error-modal.jsx';
import { ConfirmProvider } from '/providers/confirm.jsx';
import { QueryProvider } from '/providers/query.jsx';

import { Header } from '/header.jsx';
import { HEADER_HEIGHT, NAV_BREAKPOINT, SUBNAV_HEIGHT, useNav } from '/nav.jsx';
import { Footer } from '/footer.jsx';
import { AppRoutes } from '/app-routes.jsx';
import { CloudStatusProvider } from './projects/cloud-status.jsx';
import { Delayed } from '/helper/delayed.jsx';
import { ErrorBoundary } from '/helper/error-boundary.jsx';
import { SignInOutageBanner } from '/helper/sign-in-status.jsx';
import { ClientProvider } from './providers/client.jsx';
import { dropLlmAutoProjectParam, llmAutoProjectAskedAtLoad } from './projects/llm-auto-project-link.js';

// The dialog a link with ?llm-auto-project=1 opens (projects/llm-auto-project-link.js): lazy as well, it needs the projects API.
const LlmAutoProjectDialog = lazy(() =>
    import('./projects/component-llm-auto-project.jsx').then(m => ({ default: m.LlmAutoProjectDialog })));

createRoot(document.getElementById('app')).render(
    <MantineProvider
        defaultColorScheme="light"
        cssVariablesResolver={v8CssVariablesResolver}
        theme={{
            primaryColor: 'dhbw',
            // Mantine 9 changed the default radius sm(4px)->md(8px); keep the old
            // look. v8CssVariablesResolver above keeps the v8 light-variant colors.
            defaultRadius: 'sm',
            colors: {
                dhbw: ['#F5D8D8', '#E69C9A', '#DD6462', '#D52C2A', '#CF2C29', '#B32421', '#991B1A', '#7D1312', '#600B0B', '#400404'],
                neutral: ['#F0F1F1', '#D9DBDC', '#BFC3C5', '#A5A9AB', '#8B8F91', '#788187', '#5F6466', '#474C4E', '#303537', '#1A1E20'],
            },
            fontFamily: 'Arial, sans-serif',
            components: {
                // Every page wraps itself in a Container, which Mantine centres
                // by default. Left-aligned instead, because the header spans the
                // window: centred content would start at a different x than the
                // logo and the tabs above it, and the eye follows that edge.
                // The width cap stays — only the leftover space moves to the
                // right-hand side.
                Container: Container.extend({
                    styles: { root: { marginInlineStart: 0 } },
                }),
            },
        }}>
        <ErrorBoundary>
            <Localized>
                <App name="Dynamic Zones DNS API" />
            </Localized>
        </ErrorBoundary>
    </MantineProvider>
)

// Localized hands the chosen language to Mantine's calendars, which format
// their own month names and weekday headers.
//
// The `key` remounts the app when the language changes. Text inside components
// follows by itself (useTranslation subscribes), but dates do not: they are
// written by plain functions outside React — format-date.js and dayjs, called
// from helpers that no hook can reach — so a card showing a date would keep the
// old spelling until it next rendered for some other reason. Remounting on a
// deliberate, rare click is the cheap way to make the whole screen agree.
function Localized({ children }) {
    const { i18n } = useTranslation();
    return (
        <DatesProvider key={i18n.resolvedLanguage} settings={{ locale: i18n.resolvedLanguage }}>
            {children}
        </DatesProvider>
    );
}

function App() {
    return (
        <QueryProvider>
            <ErrorModalProvider>
                <ConfirmProvider>
                    <DynDnsConfigProvider>
                        <CloudConfigProvider>
                            <AuthProvider>
                                {/* Above the clients, because their 401 interceptor
                                    reports an expired session to it. */}
                                <SessionProvider>
                                    <Main />
                                </SessionProvider>
                            </AuthProvider>
                        </CloudConfigProvider>
                    </DynDnsConfigProvider>
                </ConfirmProvider>
            </ErrorModalProvider>
        </QueryProvider>
    );
}

function Main() {
    const { t } = useTranslation();
    const { user, login } = useAuth()
    const footer = <Footer title={<b>dhbwCloud Self Service</b>} version={runningVersion()} />

    // Router and clients wrap the WHOLE shell, not just the routes: the header
    // menu needs the cloud status (root admin? open requests?), and that comes
    // from the same API the section below uses.
    return (
        <Router>
        <ClientProvider>
        <CloudStatusProvider>
        {/* Above the header, which offers acting on behalf of somebody, and the
            banner below it, which says so on every page. */}
        <ActAsProvider>
        <Shell footer={footer}>
                    {/* Above the sign-in prompt as well: that is where a person
                        lands who is about to try a login that cannot work. */}
                    <SignInOutageBanner />
                    {!user ? (
                        <Delayed waitMs={200}>
                            {/* Prominent, space-filling sign-in prompt: a large card
                                centered in the main viewport area so users clearly see
                                they need to log in. */}
                            <Center mih="calc(100dvh - 160px)" p="md">
                                <Paper p={40} radius="md" withBorder shadow="md" maw={480} w="100%" ta="center">
                                    <Stack align="center" gap="lg">
                                        <ThemeIcon size={72} radius="xl" variant="light">
                                            <LogIn size={38} />
                                        </ThemeIcon>
                                        <Title order={2}>{t('app.signInTitle')}</Title>
                                        <Text c="dimmed" size="lg">
                                            {t('app.signInMessage')}
                                        </Text>
                                        <Button size="lg" onClick={login} leftSection={<LogIn size={20} />}>
                                            {t('app.logIn')}
                                        </Button>
                                    </Stack>
                                </Paper>
                            </Center>
                        </Delayed>
                    ) : (
                        <>
                            <AppRoutes />
                            {cloudProjectsEnabled && <LlmAutoProjectFromLink />}
                        </>
                    )}
        </Shell>
        </ActAsProvider>
        </CloudStatusProvider>
        </ClientProvider>
        </Router>
    );
}

// LlmAutoProjectFromLink opens the dialog of the personal LLM project where the page was loaded with ?llm-auto-project=1 (the chat links there), on whatever page that is, once the person is signed in; mounted only then, it takes the parameter out of the address, so it is kept through the sign-in and gone afterwards.
function LlmAutoProjectFromLink() {
    const [open, setOpen] = useState(llmAutoProjectAskedAtLoad);
    useEffect(() => { if (llmAutoProjectAskedAtLoad) dropLlmAutoProjectParam(); }, []);
    if (!open) return null;
    return (
        <Suspense fallback={null}>
            <LlmAutoProjectDialog onClose={() => setOpen(false)} />
        </Suspense>
    );
}

// The shell around every page. It lives below the Router because the header's
// height is not fixed: a section with a second navigation bar is taller, and
// AppShell derives the content offset from exactly this number — get it wrong
// and the page slides under the header.
function Shell({ children, footer }) {
    const { subNavItems } = useNav();
    const tall = HEADER_HEIGHT + SUBNAV_HEIGHT;

    return (
        // base: the second row is never shown below the breakpoint (the burger
        // holds the whole tree instead), so the header stays one row tall there.
        <AppShell padding="md"
            header={{ height: { base: HEADER_HEIGHT, [NAV_BREAKPOINT]: subNavItems.length > 0 ? tall : HEADER_HEIGHT } }}>
            <AppShell.Header>
                <Header />
            </AppShell.Header>
            {/* Flex column + full-viewport min-height makes the footer sticky: the
                content wrapper grows to fill the viewport, so the footer stays at
                the bottom even when content is short or briefly loading, instead of
                jumping up and back. The wrapper is a full-width block on purpose —
                the routed content sits in a Mantine Container, and as a DIRECT flex
                child its margins would shrink it to its content width and change
                its size between tabs (Manage 1223px vs others 1320px). Wrapping
                restores normal block sizing (always max-width). */}
            <AppShell.Main style={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh' }}>
                <Box style={{ flexGrow: 1 }}>
                    <ActAsBanner />
                    {children}
                </Box>
                {footer}
            </AppShell.Main>
        </AppShell>
    );
}
