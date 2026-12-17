import { Link, useSearch } from 'wouter';
import { Container, Stack, Title, Text, Paper, Button, ThemeIcon, SimpleGrid, Group } from '@mantine/core';
import { Globe, ArrowRight, FolderKanban, Sparkles, SquareTerminal, FileText, BookOpen, SquareArrowOutUpRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNav } from '/nav.jsx';
import { ExternalLink } from '/helper/external-link.jsx';
import { StartProjects } from '/projects/projects.jsx';
import { OverleafOpenButton } from '/latex-area.jsx';

// The start page is a welcome and an overview of the services, small enough to be taken in without scrolling: one compact card per service the viewer can use, each with the one button that leads into it and a link to its page in the documentation on dhbw.cloud.
//
// Which services there are comes from the navigation (useNav): a card for exactly every section of the menu, in the menu's order, so the start page never offers what the menu does not. "Verwaltung" is no service and has no card.
//
// The projects are listed per service (Cloud, Workspaces, Sprachmodelle ▸ Projekte). Only a link to a project with ?project= (project-link.js, e.g. a LaTeX project from before, which belongs to no service) still opens the list of all projects here.

// DOCS_URL is the public documentation of the DHBW Cloud; DOCS_PAGES its page per section of the menu.
export const DOCS_URL = 'https://dhbw.cloud';
const DOCS_PAGES = {
    cloud: '/dienste/cloud',
    workspaces: '/dienste/workspaces',
    llm: '/dienste/sprachmodelle',
    latex: '/dienste/overleaf',
    dyndns: '/dienste/dns-zertifikate',
};

const LOOKS = {
    cloud: { icon: FolderKanban, color: 'blue' },
    workspaces: { icon: SquareTerminal, color: 'orange' },
    llm: { icon: Sparkles, color: 'grape' },
    latex: { icon: FileText, color: 'indigo' },
    dyndns: { icon: Globe, color: 'teal' },
};

// The page a card's button leads to: for a member the service's tools (start a workspace, the LLM overview), else the first entry of its menu (its projects, or for an offer the way to one).
const TOOLS = { workspaces: '/workspaces/servers', llm: '/llm/overview' };

export function Home() {
    const search = useSearch();
    if (new URLSearchParams(search).has('project')) return <StartProjects />;
    return <Overview />;
}

function Overview() {
    const { t } = useTranslation();
    const { sections } = useNav();
    const services = sections.filter(s => LOOKS[s.id]);

    return (
        <Container size="lg" py="lg">
            <Stack gap="lg">
                <Group justify="space-between" align="flex-end" gap="md">
                    <div>
                        <Title order={2}>{t('home.hero.title')}</Title>
                        <Text size="sm" c="dimmed">{t('home.hero.intro')}</Text>
                    </div>
                    <Button component="a" href={DOCS_URL} target="_blank" rel="noopener noreferrer" variant="default" size="sm"
                        leftSection={<BookOpen size={16} />} rightSection={<SquareArrowOutUpRight size={14} />}>
                        {t('home.docs')}
                    </Button>
                </Group>

                {services.length === 0
                    ? <Text size="sm">{t('home.none')}</Text>
                    : (
                        <SimpleGrid cols={{ base: 1, sm: 2, lg: Math.min(services.length, 3) }} spacing="md">
                            {services.map(s => <ServiceCard key={s.id} section={s} />)}
                        </SimpleGrid>
                    )}
            </Stack>
        </Container>
    );
}

function ServiceCard({ section }) {
    const { t } = useTranslation();
    const { id } = section;
    const { icon: Icon, color } = LOOKS[id];
    // A member has the tools in the menu; an offer has only the projects.
    const tools = TOOLS[id] && section.items.some(i => i.href === TOOLS[id]) ? TOOLS[id] : null;
    return (
        <Paper p="md" radius="md" withBorder style={{ display: 'flex', flexDirection: 'column' }}>
            <Stack gap="xs" style={{ flex: 1 }}>
                <Group gap="sm" wrap="nowrap">
                    <ThemeIcon size={36} radius="md" variant="light" color={color}>
                        <Icon size="20" />
                    </ThemeIcon>
                    <Text fw={600} size="lg">{t(`home.services.${id}.title`)}</Text>
                </Group>
                <Text size="sm" c="dimmed">{t(`home.services.${id}.lead`)}</Text>
            </Stack>
            <Group justify="space-between" gap="xs" mt="md" wrap="nowrap">
                {/* LaTeX is Overleaf, a service of its own: the button opens it in a new tab. */}
                {id === 'latex'
                    ? <OverleafOpenButton variant="light" size="sm" color={color}>{t('home.services.latex.open')}</OverleafOpenButton>
                    : (
                        <Button component={Link} to={tools ?? section.href} variant="light" size="sm" color={color}
                            rightSection={<ArrowRight size="16" />}>
                            {t(`home.services.${id}.open`)}
                        </Button>
                    )}
                <ExternalLink href={DOCS_URL + DOCS_PAGES[id]} size="sm">{t('home.guide')}</ExternalLink>
            </Group>
        </Paper>
    );
}
