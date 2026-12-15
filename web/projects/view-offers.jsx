import { useState } from 'react';
import { useLocalStorage } from '@mantine/hooks';
import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge, Box, Button, Card, Group, SimpleGrid, Stack, Table, Text, ThemeIcon, Title, UnstyledButton } from '@mantine/core';
import { ChevronDown, ChevronRight, FileText, FolderKanban, Sparkles, SquareTerminal, Zap } from 'lucide-react';
import { llmEnabled } from '/features.js';
import { Loading, LoadError } from '/helper/query-state.jsx';
import { useAuth } from '/providers/auth.jsx';
import { useNodesApi } from './api-nodes.jsx';
import { projectKeys } from './query-keys.js';
import { useProjectConfig } from './projects.jsx';
import { useCloudStatus } from './cloud-status.jsx';
import { ProjectFormModal } from './modal-project-form.jsx';
import { formatTerm, TokenBadgeList } from './component-common.jsx';
import { LAB_KINDS, UNLIMITED_QUOTA, beyondAutoApproveRefused, budgetKinds, catalogKinds, getAuthUserEmail, hasAutoApprove, isAvailability, isConsumption, isPoolAutoApprove, isRate, kindOfResource, mostSpecificFirst, ownerEmail, resourceAmount, resourceAmountOnly, resourceName, resourceSummaryText, resourceUnitName, resourcesOfKinds, windowName } from './util-project.jsx';
import { offerOf, offerTotals, offeredAvailabilities, termOf } from './util-offers.js';
import { LlmAutoProjectAction } from './component-llm-auto-project.jsx';
import { OverleafOpenButton, latexAiInCatalogue, overleafAccess } from '/latex-area.jsx';

// OffersView ("Meine Ressourcen" on the start page, anchor #my-resources): "Meine Ressourcen" — one card per area the portal has for the viewer (Cloud, Workspaces, Sprachmodelle, LaTeX), all built alike: icon, name and status ("Sofort nutzbar", "Nur mit Antrag", "Über eigene Budgets", "Kein Zugang"), one line of what the budgets one may request from give at once (or how to get access), one action, and folded under "Details" the sums ("Sofort, ohne Antrag" and, where requests beyond the auto-approve are taken, "Insgesamt, mit Antrag"), the notes and each budget on its own. LaTeX needs no project (access to Overleaf comes from the budgets): its card shows the access instead of the sums. The budgets are those the viewer may request from (eligible-for-me: those naming them in eligible_requesters), also where they manage them as well (a root admin manages every budget); without any, an area where the viewer manages budgets reads "Über eigene Budgets"; the areas are those of the catalogue (GET /v1/config, without the areas whose feature gate is closed for the viewer, withGatedAreas), Workspaces and Sprachmodelle only where the UI has the AI service (llmEnabled), as in the navigation.
export function OffersView() {
    const { t } = useTranslation();
    const [newProject, setNewProject] = useState(null);
    const data = useOffersData();
    if (data.pending) return <Loading />;
    if (data.error) return <LoadError query={data.error} />;
    const { resources, eligible, kinds, cloudStatus } = data;

    return (
        <Stack gap="lg">
            <div>
                <Title order={3}>{t('projects.v2.offers.title')}</Title>
                <Text size="sm" c="dimmed">{t('projects.v2.offers.intro')}</Text>
            </div>
            <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg" style={{ alignItems: 'start' }}>
                {kinds.map(k => (k === 'latex'
                    ? <LatexOfferCard key={k} access={overleafAccess(eligible, resources, cloudStatus.isRoot)} resources={resources} />
                    : <AreaOfferCard key={k} kind={k} {...offerProps(data, k)} onNew={(budget) => setNewProject({ budget, kind: k })} />))}
            </SimpleGrid>
            <NewProjectDialog data={data} newProject={newProject} onClose={() => setNewProject(null)} />
        </Stack>
    );
}

// useOffersData loads what the offer cards need (the viewer's projects, the budgets they manage, the budgets they may request from) and the catalogue's kinds; shared by the start page (OffersView, all areas) and the tab "Ressourcen" of a service (AreaOffersView). Until it is ready it says "pending", or the failing query as "error".
export function useOffersData() {
    const api = useNodesApi();
    const config = useProjectConfig();
    const { user } = useAuth();
    const cloudStatus = useCloudStatus();
    const [mineQuery, myBudgetsQuery, eligibleQuery] = useQueries({
        queries: [
            { queryKey: projectKeys.mine(), queryFn: () => api.listMine(), enabled: !!api },
            { queryKey: projectKeys.myBudgets(), queryFn: () => api.listMyBudgets(), enabled: !!api },
            { queryKey: projectKeys.eligibleForMe(), queryFn: () => api.listEligibleForMe(), enabled: !!api },
        ],
    });
    if (!api || !config || eligibleQuery.isPending || mineQuery.isPending) return { pending: true };
    if (eligibleQuery.isError) return { error: eligibleQuery };

    const resources = config.resources || [];
    const me = getAuthUserEmail(user).toLowerCase();
    return {
        config,
        resources,
        cloudStatus,
        myProjects: (mineQuery.data?.items ?? []).filter(n => ownerEmail(n).toLowerCase() === me),
        myBudgets: myBudgetsQuery.data?.items ?? [],
        eligible: eligibleQuery.data?.items ?? [],
        kinds: catalogKinds(resources).filter(k => llmEnabled || !LAB_KINDS.includes(k)),
    };
}

// offerProps are the props AreaOfferCard takes from the loaded data for one kind: the budgets that offer it, whether the viewer manages some of them.
export function offerProps({ resources, myProjects, myBudgets, eligible }, kind) {
    return {
        resources,
        myProjects,
        budgets: mostSpecificFirst(eligible).filter(b => budgetKinds(b, resources).includes(kind)),
        managesSome: myBudgets.some(b => budgetKinds(b, resources).includes(kind)),
    };
}

// NewProjectDialog is the dialog "Neues Projekt" an offer card opens: newProject is null (closed) or { budget, kind }.
export function NewProjectDialog({ data, newProject, onClose }) {
    const { config, resources, myBudgets, eligible, myProjects, cloudStatus } = data;
    return (
        <ProjectFormModal
            key={newProject === null ? 'new-closed' : `new:${newProject.kind}:${newProject.budget}`}
            opened={newProject !== null}
            onClose={onClose}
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
    );
}

// AREA is the icon and colour of each area's card, as on the start page.
const AREA = {
    cloud: { icon: FolderKanban, color: 'blue' },
    workspaces: { icon: SquareTerminal, color: 'orange' },
    llm: { icon: Sparkles, color: 'grape' },
    latex: { icon: FileText, color: 'indigo' },
};

// STATUS is the colour of each status badge: now (something without a request), request (only with one), own (no budget to request from, but the viewer manages budgets of the area), none (no access).
const STATUS = { now: 'green', request: 'blue', own: 'cyan', none: 'gray' };

// AreaCard is the frame every area shares: icon, name and status badge, one line of what it gives (dimmed), the action and, where there is more, a "Details" toggle; folded below, the details. Folded by default; whether an area is unfolded is remembered per browser (self-service.offers.open.<area>). Cards take their own height (the grid aligns them at the top), so a short card beside an unfolded one stays short.
function AreaCard({ kind, status, summary, action, details, unfolded }) {
    const { t } = useTranslation();
    const { icon: Icon, color } = AREA[kind];
    const [open, setOpen] = useLocalStorage({ key: `self-service.offers.open.${kind}`, defaultValue: false, getInitialValueInEffect: false });
    // A page of its own for the area (unfolded) starts with the details open and does not touch the remembered state.
    const [openHere, setOpenHere] = useState(true);
    const shown = !!details && (unfolded ? openHere : open === true);
    const toggle = () => (unfolded ? setOpenHere(!shown) : setOpen(!shown));
    return (
        <Card withBorder radius="md" padding="lg" data-area={kind}>
            <Group gap="sm" wrap="nowrap">
                <ThemeIcon variant="light" color={color} size="lg" radius="md"><Icon size={20} /></ThemeIcon>
                <Title order={4}>{t(`projects.v2.budget.section.${kind}`)}</Title>
                <Badge variant="light" color={STATUS[status]} tt="none" ml="auto" style={{ flexShrink: 0 }}>{t(`projects.v2.offers.status.${status}`)}</Badge>
            </Group>
            <Text size="sm" c="dimmed" mt="sm" data-summary>{summary}</Text>
            {(action || details) && (
                <Group justify="space-between" align="center" mt="md" gap="sm">
                    {action || <span />}
                    {details && (
                        <UnstyledButton onClick={toggle} aria-expanded={shown}>
                            <Group gap={4} wrap="nowrap">
                                {shown ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                <Text size="sm">{t('projects.v2.offers.details')}</Text>
                            </Group>
                        </UnstyledButton>
                    )}
                </Group>
            )}
            {shown && <Box mt="md" pt="sm" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>{details}</Box>}
        </Card>
    );
}

// offerAmount is a value in the table: an amount with its unit, "ohne Obergrenze", for a rate the most per project, for a consumption resource per window.
function offerAmount(t, r, v) {
    if (v === Infinity || v === UNLIMITED_QUOTA) return t('projects.v2.offers.unlimited');
    const unit = resourceUnitName(t, r);
    const text = unit ? `${v} ${unit}` : String(v);
    // A rate is not an amount to take from: the most one project may have.
    if (isRate(r)) return t('projects.rate.perProject', { amount: text });
    // A consumption resource is an amount per window.
    return isConsumption(r) && r.window ? `${text} ${t('projects.v2.perWindow', { window: windowName(t, r.window) })}` : text;
}

// offerItem is a value in the summary line, with the resource's name: "2 Kerne", "10 Mio. Tokens je 30 Tage", "Kerne ohne Obergrenze". A name that ends in the unit's last word (unit "Mio. Tokens", name "LLM-Tokens") is left out, so it does not read "10 Mio. Tokens LLM-Tokens".
function offerItem(t, r, v) {
    if (v === Infinity || v === UNLIMITED_QUOTA) return `${resourceName(t, r)} ${t('projects.v2.offers.unlimited')}`;
    const unitWord = (resourceUnitName(t, r) || '').trim().split(/\s+/).pop()?.toLowerCase();
    const text = unitWord && !isAvailability(r) && resourceName(t, r).toLowerCase().endsWith(unitWord) ? resourceAmountOnly(t, r, v) : resourceAmount(t, r, v);
    if (isRate(r)) return t('projects.rate.perProject', { amount: text });
    // An amount per window says its window: "je 30 Tage".
    return r.window ? `${text} ${t('projects.v2.perWindow', { window: windowName(t, r.window) })}` : text;
}

// AreaOfferCard is one area with projects: in one line what its budgets give at once (or, with nothing at once, what a request can get), or without a budget how to get one; the action (a new project; for Sprachmodelle the personal LLM project while there is none and one can be had at once); in the details the sums ("Sofort, ohne Antrag" and, where a budget takes requests beyond its auto-approve and that gives more, "Insgesamt, mit Antrag"), the notes, and folded each budget on its own with a button to start a project from it alone. A budget that only approves automatically (beyondAutoApproveRefused) adds only what it gives at once (offerOf).
export function AreaOfferCard({ kind, budgets, managesSome, resources, myProjects, onNew }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const scope = resourcesOfKinds(resources, [kind]).filter(r => kindOfResource(r) === kind && !isAvailability(r));
    const totals = offerTotals(budgets, scope, myProjects);
    const rows = scope.filter(r => totals[r.id] && (totals[r.id].ask > 0 || totals[r.id].now > 0));
    const avail = offeredAvailabilities(budgets, resources, kind);
    const term = termOf(budgets);
    // "mit Antrag" only where some budget takes requests beyond what it approves automatically, and only where that is more than at once.
    const asking = budgets.some(b => !beyondAutoApproveRefused(b));
    const showAsk = asking && (rows.some(r => totals[r.id].ask !== totals[r.id].now) || avail.some(a => !a.now) || term.ask !== term.now);
    const nowRows = rows.filter(r => totals[r.id].now > 0);
    const status = nowRows.length > 0 ? 'now' : asking && budgets.length > 0 ? 'request' : managesSome ? 'own' : 'none';
    const create = <Button variant="default" onClick={() => onNew('')}>{t('projects.v2.offers.create')}</Button>;
    const action = status === 'none' ? null : kind === 'llm' ? <LlmAutoProjectAction fallback={create} /> : create;

    if (budgets.length === 0) {
        return <AreaCard kind={kind} status={status} action={action} summary={t(status === 'own' ? 'projects.v2.offers.ownOnly' : 'projects.v2.offers.noAccess')} />;
    }

    const items = (list, key) => list.map(r => offerItem(t, r, totals[r.id][key])).join(' · ');
    const summary = nowRows.length > 0 ? t('projects.v2.offers.summaryNow', { items: items(nowRows, 'now') })
        : showAsk ? t('projects.v2.offers.summaryAsk', { items: items(rows.filter(r => totals[r.id].ask > 0), 'ask') })
            : t('projects.v2.offers.summaryNothing');

    const details = (
        <>
            <OfferTable rows={rows} totals={totals} avail={avail} term={term} showAsk={showAsk} />
            {/* Consumption resources (LLM tokens): what one gets at once is the limit per person; the budget's limit bounds what all projects below consume together, not what is promised. */}
            {rows.some(isConsumption) && <Text size="xs" c="dimmed" mt="xs">{t('projects.v2.offers.consumptionNote')}</Text>}
            {budgets.length > 1 && asking && <Text size="xs" c="dimmed" mt="xs">{t('projects.v2.offers.split')}</Text>}
            <Box mt="md">
                <UnstyledButton onClick={() => setOpen(v => !v)} aria-expanded={open} maw="100%">
                    <Group gap={8} wrap="nowrap">
                        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        <Text size="sm" fw={600} style={{ whiteSpace: 'nowrap' }}>{t('projects.v2.offers.fromBudgets', { count: budgets.length })}</Text>
                        {!open && <Text size="sm" c="dimmed" truncate>{budgets.map(b => b.name || b.id).join(' · ')}</Text>}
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
        </>
    );

    return <AreaCard kind={kind} status={status} action={action} summary={summary} details={details} />;
}

// OfferTable is the sums of an area: per quantity at once and, with showAsk, in total with a request, the availabilities (networks, GPU flavours, models), and the longest term.
function OfferTable({ rows, totals, avail, term, showAsk }) {
    const { t } = useTranslation();
    const termText = (d) => (d === null ? t('projects.v2.offers.noTermLimit') : d === 0 ? '–' : formatTerm(t, d));
    const num = { fontVariantNumeric: 'tabular-nums' };
    return (
        <Table verticalSpacing="xs" layout="fixed">
            <Table.Thead>
                <Table.Tr>
                    <Table.Th w="34%" />
                    <Table.Th><Group gap={4} wrap="nowrap"><Zap size={14} color="var(--mantine-color-green-7)" style={{ flexShrink: 0 }} />{t('projects.v2.offers.now')}</Group></Table.Th>
                    {showAsk && <Table.Th>{t('projects.v2.offers.ask')}</Table.Th>}
                </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
                {rows.map(r => (
                    <Table.Tr key={r.id}>
                        <Table.Td><Text size="sm">{resourceName(t, r)}</Text></Table.Td>
                        <Table.Td><Text size="sm" fw={600} style={num}>{totals[r.id].now > 0 ? offerAmount(t, r, totals[r.id].now) : '–'}</Text></Table.Td>
                        {showAsk && <Table.Td><Text size="sm" style={num}>{offerAmount(t, r, totals[r.id].ask)}</Text></Table.Td>}
                    </Table.Tr>
                ))}
                {avail.length > 0 && (
                    <Table.Tr>
                        <Table.Td><Text size="sm">{t('projects.v2.offers.availabilities')}</Text></Table.Td>
                        <Table.Td><Text size="sm">{avail.filter(a => a.now).map(a => resourceName(t, a.resource)).join(', ') || '–'}</Text></Table.Td>
                        {showAsk && <Table.Td><Text size="sm">{avail.map(a => resourceName(t, a.resource)).join(', ')}</Text></Table.Td>}
                    </Table.Tr>
                )}
                <Table.Tr>
                    <Table.Td><Text size="sm">{t('projects.v2.offers.term')}</Text></Table.Td>
                    <Table.Td><Text size="sm">{termText(term.now)}</Text></Table.Td>
                    {showAsk && <Table.Td><Text size="sm">{termText(term.ask)}</Text></Table.Td>}
                </Table.Tr>
            </Table.Tbody>
        </Table>
    );
}

// LatexOfferCard is the area LaTeX (unfolded: the details start open, as on the page of its own): with access (an overleafAccess result) the compile time per run, the storage and the AI in the editor in one line, the way to Overleaf, and in the details the same as a table with the note that no project is needed; without, how access comes about. No project and no budgets to pick: Overleaf asks os-mgt-api by itself.
export function LatexOfferCard({ access, resources, unfolded }) {
    const { t } = useTranslation();
    if (!access) return <AreaCard kind="latex" status="none" summary={t('projects.v2.offers.latex.noAccess')} />;
    const ai = latexAiInCatalogue(resources);
    const summary = [
        t('projects.v2.offers.latex.summaryCompile', { seconds: access.compileSeconds }),
        access.storageMb > 0 && t('projects.v2.offers.latex.storageValue', { mb: access.storageMb }),
        ai && t(access.ai ? 'projects.v2.offers.latex.summaryAi' : 'projects.v2.offers.latex.summaryNoAi'),
    ].filter(Boolean).join(' · ');
    const values = [
        [t('projects.v2.offers.latex.compile'), t('projects.v2.offers.latex.compileValue', { seconds: access.compileSeconds })],
        access.storageMb > 0 && [t('projects.v2.offers.latex.storage'), t('projects.v2.offers.latex.storageValue', { mb: access.storageMb })],
        ai && [t('projects.v2.offers.latex.ai'), t(access.ai ? 'projects.v2.offers.latex.yes' : 'projects.v2.offers.latex.no')],
    ].filter(Boolean);
    const details = (
        <>
            <Table verticalSpacing="xs" layout="fixed">
                <Table.Tbody>
                    {values.map(([label, value]) => (
                        <Table.Tr key={label}>
                            <Table.Td w="34%"><Text size="sm">{label}</Text></Table.Td>
                            <Table.Td><Text size="sm" fw={600} style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</Text></Table.Td>
                        </Table.Tr>
                    ))}
                </Table.Tbody>
            </Table>
            <Text size="xs" c="dimmed" mt="xs">{t('projects.v2.offers.latexNoProject')}</Text>
        </>
    );
    return <AreaCard kind="latex" status="now" unfolded={unfolded} summary={summary} details={details} action={<OverleafOpenButton variant="default" size="sm">{t('projects.v2.action.overleaf')}</OverleafOpenButton>} />;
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
