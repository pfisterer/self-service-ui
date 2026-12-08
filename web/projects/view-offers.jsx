import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, Badge, Box, Button, Card, Group, Stack, Table, Text, ThemeIcon, Title, UnstyledButton } from '@mantine/core';
import { ChevronDown, ChevronRight, FileText, FolderKanban, Sparkles, SquareTerminal, Zap } from 'lucide-react';
import { Loading, LoadError } from '/helper/query-state.jsx';
import { useAuth } from '/providers/auth.jsx';
import { useNodesApi } from './api-nodes.jsx';
import { projectKeys } from './query-keys.js';
import { useProjectConfig } from './projects.jsx';
import { useCloudStatus } from './cloud-status.jsx';
import { ProjectFormModal } from './modal-project-form.jsx';
import { formatTerm, TokenBadgeList } from './component-common.jsx';
import { COLOR, NEW_PROJECT_KINDS, UNLIMITED_QUOTA, beyondAutoApproveRefused, budgetKinds, catalogKinds, getAuthUserEmail, hasAutoApprove, isAvailability, isConsumption, isPoolAutoApprove, isRate, kindOfResource, mostSpecificFirst, ownerEmail, resourceName, resourceSummaryText, resourceUnitName, resourcesOfKinds, windowName } from './util-project.jsx';
import { offerOf, offerTotals, offeredAvailabilities, termOf } from './util-offers.js';
import { QuickStartButton } from './component-quick-start.jsx';
import { LlmAutoProjectNotice } from './component-llm-auto-project.jsx';
import { OverleafAccessText, OverleafOpenButton, overleafAccess } from '/latex-area.jsx';

// OffersView (/projects/offers, new layout): "Meine Ressourcen" — one card per area (Cloud, Workspaces, Sprachmodelle) with what the budgets one may request from offer there, added up ("Sofort, ohne Antrag" and "Insgesamt, mit Antrag"), the buttons to start a project, and folded inside the card each budget on its own; last the card of LaTeX, which needs no project (access to Overleaf comes from the budgets), only for whoever has access. The same budgets as the former "Budgets für neue Projekte" under the project lists: those the viewer may request from and does not manage.
export function OffersView() {
    const { t } = useTranslation();
    const api = useNodesApi();
    const config = useProjectConfig();
    const { user } = useAuth();
    const cloudStatus = useCloudStatus();
    const [newProject, setNewProject] = useState(null);
    const [mineQuery, myBudgetsQuery, eligibleQuery] = useQueries({
        queries: [
            { queryKey: projectKeys.mine(), queryFn: () => api.listMine(), enabled: !!api },
            { queryKey: projectKeys.myBudgets(), queryFn: () => api.listMyBudgets(), enabled: !!api },
            { queryKey: projectKeys.eligibleForMe(), queryFn: () => api.listEligibleForMe(), enabled: !!api },
        ],
    });
    if (!api || !config || eligibleQuery.isPending || mineQuery.isPending) return <Loading />;
    if (eligibleQuery.isError) return <LoadError query={eligibleQuery} />;

    const resources = config.resources || [];
    const me = getAuthUserEmail(user).toLowerCase();
    const myProjects = (mineQuery.data?.items ?? []).filter(n => ownerEmail(n).toLowerCase() === me);
    const myBudgets = myBudgetsQuery.data?.items ?? [];
    const managed = new Set(myBudgets.map(b => b.id));
    const eligible = eligibleQuery.data?.items ?? [];
    // LaTeX is no project kind: its card (LatexOfferCard) shows the access instead of a table.
    const kinds = catalogKinds(resources).filter(k => NEW_PROJECT_KINDS.includes(k) && eligible.some(b => !managed.has(b.id) && budgetKinds(b, resources).includes(k)));
    const overleaf = overleafAccess(eligible, resources, cloudStatus.isRoot);

    return (
        <Stack gap="lg">
            <div>
                <Title order={3}>{t('projects.v2.offers.title')}</Title>
                <Text size="sm" c="dimmed">{t('projects.v2.offers.intro')} {t('projects.v2.offers.split')}</Text>
            </div>
            {kinds.map(k => (
                <AreaOfferCard key={k} kind={k} resources={resources} myProjects={myProjects}
                    budgets={mostSpecificFirst(eligible).filter(b => !managed.has(b.id) && budgetKinds(b, resources).includes(k))}
                    onNew={(budget) => setNewProject({ budget, kind: k })} />
            ))}
            {overleaf && <LatexOfferCard access={overleaf} />}
            {kinds.length === 0 && <Alert color={COLOR.attention} variant="light">{t('projects.myProjects.none')}</Alert>}

            <ProjectFormModal
                key={newProject === null ? 'new-closed' : `new:${newProject.kind}:${newProject.budget}`}
                opened={newProject !== null}
                onClose={() => setNewProject(null)}
                resources={resources}
                roles={config.roles}
                myBudgets={myBudgets}
                eligibleBudgets={eligible}
                myProjects={myProjects}
                isRoot={cloudStatus.isRoot}
                onBudgetChanged={cloudStatus.refresh}
                initialBudgetId={newProject?.budget || null}
                initialKind={newProject?.kind ?? null}
            />
        </Stack>
    );
}

// AREA is the icon and colour of each area's card, as on the start page.
const AREA = {
    cloud: { icon: FolderKanban, color: 'blue' },
    workspaces: { icon: SquareTerminal, color: 'orange' },
    llm: { icon: Sparkles, color: 'grape' },
    latex: { icon: FileText, color: 'indigo' },
};

// AreaHeader is the head of an area's card: icon and name, and on the right what to do there.
function AreaHeader({ kind, children }) {
    const { t } = useTranslation();
    const { icon: Icon, color } = AREA[kind];
    return (
        <Group justify="space-between" align="center" wrap="wrap" gap="sm">
            <Group gap="sm">
                <ThemeIcon variant="light" color={color} size="lg" radius="md"><Icon size={20} /></ThemeIcon>
                <Title order={4}>{t(`projects.v2.budget.section.${kind}`)}</Title>
            </Group>
            <Group gap="sm">{children}</Group>
        </Group>
    );
}

// AreaOfferCard is one area: what its budgets offer, added up ("Sofort, ohne Antrag" and "Insgesamt, mit Antrag", the latter including the former), the buttons to start a project, and folded, each budget on its own with a button to start a project from it alone.
function AreaOfferCard({ kind, budgets, resources, myProjects, onNew }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const scope = resourcesOfKinds(resources, [kind]).filter(r => kindOfResource(r) === kind && !isAvailability(r));
    const totals = offerTotals(budgets, scope, myProjects);
    const amount = (r, v) => {
        if (v === Infinity || v === UNLIMITED_QUOTA) return t('projects.v2.offers.unlimited');
        const unit = resourceUnitName(t, r);
        const text = unit ? `${v} ${unit}` : String(v);
        // A rate is not an amount to take from: the most one project may have.
        if (isRate(r)) return t('projects.rate.perProject', { amount: text });
        // A consumption resource is an amount per window.
        return isConsumption(r) && r.window ? `${text} ${t('projects.v2.perWindow', { window: windowName(t, r.window) })}` : text;
    };
    const rows = scope.filter(r => totals[r.id] && (totals[r.id].ask > 0 || totals[r.id].now > 0));
    const avail = offeredAvailabilities(budgets, resources, kind);
    const term = termOf(budgets);
    const termText = (d) => (d === null ? t('projects.v2.offers.noTermLimit') : d === 0 ? '–' : formatTerm(t, d));
    const num = { fontVariantNumeric: 'tabular-nums' };

    return (
        <Card withBorder radius="md" padding="lg">
            <AreaHeader kind={kind}>
                <QuickStartButton area={kind} budgets={budgets} scope={scope} myProjects={myProjects} />
                <Button variant="default" onClick={() => onNew('')}>{t('projects.v2.newProject')}</Button>
            </AreaHeader>
            <Table verticalSpacing="xs" mt="md" layout="fixed">
                <Table.Thead>
                    <Table.Tr>
                        <Table.Th w="34%" />
                        <Table.Th><Group gap={4} wrap="nowrap"><Zap size={14} color="var(--mantine-color-green-7)" />{t('projects.v2.offers.now')}</Group></Table.Th>
                        <Table.Th>{t('projects.v2.offers.ask')}</Table.Th>
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {rows.map(r => (
                        <Table.Tr key={r.id}>
                            <Table.Td><Text size="sm">{resourceName(t, r)}</Text></Table.Td>
                            <Table.Td><Text size="sm" fw={600} style={num}>{totals[r.id].now > 0 ? amount(r, totals[r.id].now) : '–'}</Text></Table.Td>
                            <Table.Td><Text size="sm" style={num}>{amount(r, totals[r.id].ask)}</Text></Table.Td>
                        </Table.Tr>
                    ))}
                    {avail.length > 0 && (
                        <Table.Tr>
                            <Table.Td><Text size="sm">{t('projects.v2.offers.availabilities')}</Text></Table.Td>
                            <Table.Td><Text size="sm">{avail.filter(a => a.now).map(a => resourceName(t, a.resource)).join(', ') || '–'}</Text></Table.Td>
                            <Table.Td><Text size="sm">{avail.map(a => resourceName(t, a.resource)).join(', ')}</Text></Table.Td>
                        </Table.Tr>
                    )}
                    <Table.Tr>
                        <Table.Td><Text size="sm">{t('projects.v2.offers.term')}</Text></Table.Td>
                        <Table.Td><Text size="sm">{termText(term.now)}</Text></Table.Td>
                        <Table.Td><Text size="sm">{termText(term.ask)}</Text></Table.Td>
                    </Table.Tr>
                </Table.Tbody>
            </Table>
            {/* Consumption resources (LLM tokens): what one gets at once is the limit per person; the budget's limit bounds what all projects below consume together, not what is promised. */}
            {rows.some(isConsumption) && <Text size="xs" c="dimmed" mt="xs">{t('projects.v2.offers.consumptionNote')}</Text>}
            {kind === 'llm' && <Box mt="sm"><LlmAutoProjectNotice /></Box>}

            <Box mt="md" pt="sm" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
                <UnstyledButton onClick={() => setOpen(v => !v)} aria-expanded={open}>
                    <Group gap={8} wrap="nowrap">
                        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        <Text size="sm" fw={600}>{t('projects.v2.offers.fromBudgets', { count: budgets.length })}</Text>
                        {!open && <Text size="sm" c="dimmed" truncate maw={600}>{budgets.map(b => b.name || b.id).join(' · ')}</Text>}
                    </Group>
                </UnstyledButton>
                {open && (
                    <Card withBorder radius="md" padding={0} mt="sm">
                        {budgets.map(b => (
                            <BudgetOfferRow key={b.id} budget={b} scope={scope} myProjects={myProjects} onPick={() => onNew(b.id)} />
                        ))}
                    </Card>
                )}
            </Box>
        </Card>
    );
}

// LatexOfferCard is the area LaTeX: what the budgets give in Overleaf (an overleafAccess result) and the way there; no project, no budgets to pick.
function LatexOfferCard({ access }) {
    const { t } = useTranslation();
    return (
        <Card withBorder radius="md" padding="lg">
            <AreaHeader kind="latex"><OverleafOpenButton size="sm" /></AreaHeader>
            <Stack gap={4} mt="md">
                <OverleafAccessText access={access} />
                <Text size="xs" c="dimmed">{t('projects.v2.offers.latexNoProject')}</Text>
            </Stack>
        </Card>
    );
}

// BudgetOfferRow is one budget: name and whether it grants at once, who runs it and its longest term, the viewer's own share (or that it all goes on request), what happens beyond it, the pool, and "Nur hieraus".
function BudgetOfferRow({ budget, scope, myProjects, onPick }) {
    const { t } = useTranslation();
    const instant = hasAutoApprove(budget);
    const offer = offerOf(budget, scope, myProjects);
    const own = Object.fromEntries(Object.entries(offer).map(([id, v]) => [id, v.now === Infinity ? UNLIMITED_QUOTA : v.now]));
    const pool = Object.fromEntries(Object.entries(offer).map(([id, v]) => [id, v.ask === Infinity ? UNLIMITED_QUOTA : v.ask]));
    const ownText = resourceSummaryText(t, scope, own);
    return (
        <Box p="md" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
            <Group justify="space-between" align="center" wrap="wrap" gap="md">
                <Stack gap={4} style={{ flex: '1 1 260px', minWidth: 0 }}>
                    <Group gap={8}>
                        <Text fw={600}>{budget.name || budget.id}</Text>
                        <Badge size="sm" variant="light" color={instant ? 'green' : 'blue'} tt="none">{instant ? t('projects.v2.offers.instant') : t('projects.v2.offers.onRequest')}</Badge>
                    </Group>
                    <Group gap={6} wrap="wrap">
                        <Text size="xs" c="dimmed">{t('projects.v2.offers.managedBy')}</Text>
                        <TokenBadgeList tokens={budget.admin_scope} size="xs" emptyMessage={t('projects.fact.managedByEmpty')} />
                        {budget.max_project_term_days && <Text size="xs" c="dimmed">· {t('projects.v2.offers.termAtMost', { term: formatTerm(t, budget.max_project_term_days) })}</Text>}
                    </Group>
                </Stack>
                <Stack gap={2} style={{ flex: '1 1 260px', minWidth: 0 }}>
                    <Text size="sm">{t('projects.v2.offers.yourShare')}: <b>{instant ? (ownText || t('projects.offers.nothing')) : '–'}</b></Text>
                    <Text size="xs" c="dimmed">{!instant ? t('projects.v2.offers.allOnRequest') : beyondAutoApproveRefused(budget) ? t('projects.v2.offers.beyondRefused') : t('projects.v2.offers.beyondRequest')}</Text>
                </Stack>
                <Text size="xs" c="dimmed" style={{ flex: '1 1 180px' }}>{t('projects.v2.offers.pool')}: {budget.inherits_limit ? t('projects.offers.noOwnLimit') : (resourceSummaryText(t, scope, pool) || '–')}{instant && isPoolAutoApprove(budget) ? ` · ${t('projects.v2.offers.poolShared')}` : ''}</Text>
                <Button variant="default" onClick={onPick}>{t('projects.v2.offers.onlyHere')}</Button>
            </Group>
        </Box>
    );
}
