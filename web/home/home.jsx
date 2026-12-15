import { Link } from 'wouter';
import { Container, Stack, Title, Text, Paper, Button, ThemeIcon, SimpleGrid, List, Group } from '@mantine/core';
import { Globe, ShieldCheck, ArrowRight, FolderKanban, Sparkles, SquareTerminal, FileText } from 'lucide-react';
import { Loading } from '/helper/query-state.jsx';
import { Trans, useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { cloudProjectsEnabled, dnsZonesEnabled } from '/features.js';
import { hasWorkspaces } from '/gpu/access.js';
import { useLlmMe } from '/llm/use-llm-me.jsx';
import { useCloudStatus } from '/projects/cloud-status.jsx';
import { useNodesApi } from '/projects/api-nodes.jsx';
import { projectKeys } from '/projects/query-keys.js';
import { MyResources, ProjectsShell, StartProjects } from '/projects/projects.jsx';
import { OverleafAccessText, OverleafOpenButton, useOverleafAccess } from '/latex-area.jsx';

// First-run friendly landing page: what this portal offers, one card per
// service, each with the one button that gets someone started there. Most
// users arrive here on their first login and do not yet know what to do.
//
// The budget/delegation side of Cloud Projects is deliberately absent — it
// concerns the handful of people who hand out resources, not the people
// arriving here.
//
// Which sections exist comes from /features.js — the same statement the header
// and the router read — and, for the language models, from whether the LLM
// service lets this person in (use-llm-me.jsx). A card for a section that is not
// there would send its button to the 404 page.

export function Home() {
    const { t } = useTranslation();
    const acmeServer = window.appconfig?.acmeServer || 'https://certificates.dhbw.cloud';
    const acmeHost = acmeServer.replace(/^https?:\/\//, '').replace(/\/$/, '');
    const { me: llmMe, hasAccess, isAdmin } = useLlmMe();
    const { offered, uiV2, ready } = useCloudStatus();
    // The new layout: whoever has a project gets all of them and "Meine Ressourcen" instead of the service cards (same key as MyProjectsView, so the list is fetched once).
    const nodesApi = useNodesApi();
    const withProjectList = uiV2 && cloudProjectsEnabled;
    const mine = useQuery({ queryKey: projectKeys.mine(), queryFn: () => nodesApi.listMine(), enabled: !!nodesApi && withProjectList });
    const hasProjects = withProjectList && (mine.data?.items?.length ?? 0) > 0;
    // Like the menu: with LLM tokens, or with a budget in reach to get some.
    const withLlm = !!llmMe && (hasAccess || offered.includes('llm'));
    // Like the menu: member of a project with workspaces (or admin), or a budget in reach offers one.
    const withWorkspaces = !!llmMe && (hasWorkspaces(llmMe, isAdmin) || offered.includes('workspaces'));
    // LaTeX (Overleaf) is no project kind: the card shows the access the budgets give and opens Overleaf, only for whoever has access (latex-area.jsx); without access, or while the budgets are asked for, there is no card.
    const overleaf = useOverleafAccess();

    const services = [
        cloudProjectsEnabled && {
            key: 'projects',
            icon: FolderKanban,
            color: 'blue',
            to: '/cloud/projects',
        },
        withWorkspaces && {
            key: 'workspaces',
            icon: SquareTerminal,
            color: 'orange',
            to: hasWorkspaces(llmMe, isAdmin) && !cloudProjectsEnabled ? '/workspaces/servers' : '/workspaces/projects',
        },
        withLlm && {
            key: 'llm',
            icon: Sparkles,
            color: 'grape',
            to: hasAccess ? '/llm/overview' : '/llm/projects',
        },
        overleaf?.access && {
            key: 'latex',
            icon: FileText,
            color: 'indigo',
            status: <OverleafAccessText access={overleaf.access} />,
            // Overleaf is a service of its own: the button opens it in a new tab.
            action: <OverleafOpenButton variant="light" size="sm" mt="md" fullWidth />,
        },
        dnsZonesEnabled && {
            key: 'dns',
            icon: Globe,
            color: 'teal',
            to: '/dyndns/zones',
        },
    ].filter(Boolean);

    // Until the gate is known uiV2 is false only because nothing has been asked yet, and until the list is there it is not known who has projects: show nothing that could give way to something else (the classic cards to the projects), so the start page does not jump.
    if (cloudProjectsEnabled && !ready) return <Loading />;
    if (hasProjects) return <StartProjects />;
    if (withProjectList && mine.isPending) return <Loading />;

    const page = (
            <Stack gap="lg">
                <div>
                    <Title order={2}>{t('home.hero.title')}</Title>
                    <Text size="sm" c="dimmed">{t('home.hero.intro')}</Text>
                </div>

                {/* Four cards as two rows of two: four columns leave too little width for the lists. */}
                <SimpleGrid cols={{ base: 1, md: services.length === 4 ? 2 : Math.min(services.length, 3) }} spacing="md">
                    {services.map(({ key, icon: Icon, color, to, status, action }) => (
                        <Paper key={key} p="lg" shadow="xs" radius="md" withBorder
                            style={{ display: 'flex', flexDirection: 'column' }}>
                            <Stack gap="sm" style={{ flex: 1 }}>
                                <Group gap="sm" wrap="nowrap">
                                    <ThemeIcon size={40} radius="md" variant="light" color={color}>
                                        <Icon size="22" />
                                    </ThemeIcon>
                                    <Text fw={600} size="lg">{t(`home.services.${key}.title`)}</Text>
                                </Group>
                                <Text size="sm">{t(`home.services.${key}.lead`)}</Text>
                                <List size="sm" spacing={6} c="dimmed">
                                    {['a', 'b', 'c'].map(p => (
                                        <List.Item key={p}>{t(`home.services.${key}.${p}`)}</List.Item>
                                    ))}
                                </List>
                                {status}
                            </Stack>
                            {to ? (
                                <Button component={Link} to={to} variant="light" mt="md" fullWidth
                                    rightSection={<ArrowRight size="16" />}>
                                    {t(`home.services.${key}.open`)}
                                </Button>
                            ) : action}
                        </Paper>
                    ))}
                </SimpleGrid>

                {/* The one rule that surprises people: the names handed out here
                    take certificates only from the DHBW's own CA. */}
                {dnsZonesEnabled && (
                    <Group gap="sm" wrap="nowrap" align="flex-start">
                        <ThemeIcon size={28} radius="md" variant="light" color="blue">
                            <ShieldCheck size="16" />
                        </ThemeIcon>
                        <Text size="sm" c="dimmed">
                            <Trans i18nKey="home.acme" values={{ host: acmeHost }}
                                components={{ 1: <b />, 2: <b /> }} />
                        </Text>
                    </Group>
                )}
            </Stack>
    );
    if (withProjectList) return <ProjectsShell page="start"><Stack gap="xl">{page}<MyResources /></Stack></ProjectsShell>;
    return <Container size="lg" py="lg">{page}</Container>;
}
