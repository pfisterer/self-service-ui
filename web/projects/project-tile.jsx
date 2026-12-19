import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useTranslation } from 'react-i18next';
import { useClipboard } from '@mantine/hooks';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Anchor, Badge, Box, Button, Card, Drawer, Group, Menu, Progress, Stack, Table, Tabs, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { formatDate } from '../format-date.js';
import { useProjectConfig } from './projects.jsx';
import { useAuth } from '/providers/auth.jsx';
import { useAiAreasVisible } from '/ai-areas.jsx';
import { overleafUrl } from '/features.js';
import { AutoCreatedBadge, MemberSummary, PersonBadge } from './component-common.jsx';
import { AttributesView, hasAttributes } from './component-node-attributes.jsx';
import { AllocationList, allocationNode } from './component-allocations.jsx';
import { budgetPathText } from './component-budget-path.jsx';
import { ProjectCaps } from './component-caps.jsx';
import { AccessTab, NodeFacts, NodeHistoryPanel, PendingChange, ProjectConsumption, ProjectResourcesNow } from './modal-inspect.jsx';
import { SyncErrorDetails } from './component-project-resources.jsx';
import {
    COLOR, UNLIMITED_QUOTA, deletesOnRequest, deletionRequested, expiryTone, getAuthUserEmail, holdsProject, isMemberView, isProvisioning, isRetired,
    liveAllocations, managesAllocation, measuredUse, nodeTitle, openstackProjectUrl, openstackSide, overageEntries, ownerEmail, projectActions, projectKinds,
    formatCount, isConsumption, isRate, resourceName, resourceSummaryText, resourceUnitName, windowName,
} from './util-project.jsx';
import { LIMITS_TAB, listBars, panelActions, rowButtons, tileActions, tileBars, tileFlag, tileHasDetails, tileKind } from './util-tile.js';

// The unified project tile and what belongs to it: the list row, the "Mehr" menu and the side panel. One shape for every kind: the kind, a chip only where something differs, the name (opening the side panel), at most three bars, one line of facts, and two buttons plus "Details" (the side panel; "Mehr" is only there). The decisions are in util-tile.js.

export const PANEL_TABS = ['overview', 'allocations', 'members', 'usage', 'history'];

// panelTab is the side panel's tab for a tab of the project's dialogs (the details dialog's ids, see modal-inspect.jsx): the panel takes the place of that dialog, so "Details" or "Verbrauch" from anywhere lands on the matching tab.
export function panelTab(tab) {
    if (PANEL_TABS.includes(tab)) return tab;
    return { access: 'members' }[tab] ?? 'overview';
}

// useTileModel gathers what a tile, a row and the panel show of one project. ctx: resources (of the page), filter (the page's kind or 'all'), perspective ('owner' or 'member'), start (where a workspace starts, relative to /workspaces), jobsHref (the project's batch jobs), clouds (where its clouds.yaml is made, relative to the site), active ({ count, href } of the viewer's own running workspaces), envBuild, managedIds, isRoot.
export function useTileModel(node, ctx) {
    const { t } = useTranslation();
    const config = useProjectConfig();
    const { user } = useAuth();
    const { llmArea } = useAiAreasVisible();
    const { resources = [], allResources = resources, filter = 'all', perspective = 'owner', start = null, jobsHref = null, clouds = null, active = null, envBuild = null, managedIds = null, isRoot = false } = ctx;
    const me = getAuthUserEmail(user).toLowerCase();
    const memberView = perspective === 'member' || isMemberView(node);
    const can = memberView ? { details: true } : projectActions(node, { manager: perspective === 'manager', canDelete: deletesOnRequest(config?.retirement) });
    const kinds = projectKinds(node, resources);
    // The page's resources leave out the other services, so only allResources tells whether the project is of several services (what the kind line says).
    const allKinds = projectKinds(node, allResources);
    const kind = tileKind(kinds, filter);
    const allocations = liveAllocations(node);
    const waitingMine = allocations.filter(a => (a.status === 'pending' || a.status === 'change_pending') && managesAllocation(a, managedIds, isRoot));
    const decideOn = waitingMine[0] ?? null;
    const holder = !memberView && (perspective === 'owner' || holdsProject(node, me));
    const releasable = holder || (allocations.length > 0 && allocations.every(a => managesAllocation(a, managedIds, isRoot)));
    const openstackUrl = openstackProjectUrl(config?.openstackDashboardUrl, node);
    const usage = !!openstackSide(node).external_id;
    // A LaTeX project is worked on in Overleaf, once it runs (overleafUrl from the UI's configuration, else no link).
    const overleaf = overleafUrl && (node.status === 'approved' || node.status === 'change_pending') && !deletionRequested(node) ? overleafUrl : null;
    const actions = tileActions({
        kind, can, openstackUrl, start, keys: kind === 'llm' && llmArea === 'member' && node.status === 'approved', overleaf,
        jobs: !!jobsHref, clouds, llm: projectKinds(node, allResources).includes('llm'), decide: !!decideOn, releasable, usage, memberView,
    });
    const limit = node.limit || {};
    const inUse = measuredUse(node);
    const bars = tileBars(resources, limit, inUse);
    // The list shows its bars in the catalogue's order, so the same resources stand one under the other from row to row; the chip still looks at the fullest one.
    const rowBars = listBars(resources, limit, inUse, kind);
    const full = bars.find(b => b.high);
    const flag = tileFlag({
        status: node.status,
        provisioning: isProvisioning(node, config?.provisioningEnabled, resources, config?.providers),
        decide: !!decideOn,
        overage: overageEntries(resources, node).length > 0,
        expiryTone: !isRetired(node) && node.termination_date ? expiryTone(node.termination_date) : 'gray',
        envFailed: envBuild?.status === 'failed',
        deleting: deletionRequested(node),
        full: full ? resourceName(t, full.resource) : null,
    });
    const budgets = [...new Set(allocations.map(a => a.budget_name || a.budget_id))];
    // The whole path of each budget, in the order of budgets (a name that repeats keeps the path of its first allocation).
    const budgetPaths = budgets.map(b => { const a = allocations.find(x => (x.budget_name || x.budget_id) === b); return budgetPathText(a.budget_path, b); });
    const members = (node.authorized_users || []).length;
    const title = nodeTitle(node);
    // The purpose, unless it already is the title (a project without a name is called by its purpose).
    const description = node.reason && node.reason !== title ? node.reason : '';
    return {
        node, kind, kinds, allKinds, kindOnPage: filter !== 'all' && allKinds.length === 1 && allKinds[0] === filter, actions, flag, bars, rowBars, inUse, limit, budgets, budgetPaths, members, title, description, memberView, holder, decideOn, openstackUrl, overleaf, start, jobsHref, clouds, active,
        owner: ownerEmail(node), allocations,
        // Without bars the tile says what is granted in words, but never the rates (limits per minute are read in the details); a project with only rates then says nothing rather than "no resources yet", which would be wrong.
        summary: resourceSummaryText(t, resources.filter(r => !isRate(r)), limit),
        onlyRates: resources.some(r => isRate(r) && (limit[r.id] ?? 0) !== 0),
    };
}

// useTileActs turns the action ids of a tile into what they do. onAction is the view's (dialogs), onOpen(node, tab) opens the side panel.
export function useTileActs(model, { onAction, onOpen }) {
    const [, navigate] = useLocation();
    const clipboard = useClipboard({ timeout: 1500 });
    const { node, decideOn, openstackUrl, overleaf, start, jobsHref, clouds } = model;
    const run = (id) => {
        switch (id) {
            case 'openstack': window.open(openstackUrl, '_blank', 'noopener'); break;
            case 'start': navigate(`~/workspaces${start}`); break;
            case 'keys': navigate('~/llm/keys'); break;
            case 'overleaf': window.open(overleaf, '_blank', 'noopener'); break;
            case 'jobs': navigate(`~${jobsHref}`); break;
            case 'clouds': navigate(`~${clouds}`); break;
            case 'decide': onAction?.('decide', decideOn ? allocationNode(decideOn, node) : node); break;
            case 'edit': onAction?.('change', node); break;
            case 'limits': onAction?.('change', node, LIMITS_TAB); break;
            case 'details': onOpen?.(node, 'overview'); break;
            case 'usage': onOpen?.(node, 'usage'); break;
            case 'members': onOpen?.(node, 'members'); break;
            case 'history': onOpen?.(node, 'history'); break;
            case 'link': clipboard.copy(`${window.location.origin}/projects?project=${encodeURIComponent(node.id)}`); break;
            default: onAction?.(id, node);
        }
    };
    return { run, copied: clipboard.copied };
}

// MoreMenu is the "Mehr" button: well visible (a labelled, bordered button, not three dots), each entry with a short explanation, the dangerous ones red behind a divider.
export function MoreMenu({ items, run, copied, size = 'sm' }) {
    const { t } = useTranslation();
    const [opened, setOpened] = useState(false);
    if (!items.length) return null;
    // A menu of one entry is a detour: the entry is its own button then (red when it is a dangerous one).
    if (items.length === 1) {
        const [item] = items;
        return (
            <Button variant={item.danger ? 'light' : 'default'} color={item.danger ? 'red' : undefined} size={size} title={t(`projects.v2.hint.${item.id}`)} onClick={() => run(item.id)}>
                {item.id === 'link' && copied ? t('projects.actions.linkCopied') : t(`projects.v2.action.${item.id}`)}
            </Button>
        );
    }
    const firstDanger = items.findIndex(i => i.danger);
    return (
        <Menu opened={opened} onChange={setOpened} position="bottom-end" width={270} shadow="md" withinPortal>
            <Menu.Target>
                <Button variant="default" size={size} rightSection={<ChevronDown size={14} />} aria-haspopup="menu">{t('projects.v2.more')}</Button>
            </Menu.Target>
            <Menu.Dropdown>
                {items.map((item, i) => (
                    <Box key={item.id}>
                        {i === firstDanger && i > 0 && <Menu.Divider />}
                        <Menu.Item color={item.danger ? 'red' : undefined} onClick={() => run(item.id)} closeMenuOnClick={item.id !== 'link'}>
                            <Text size="sm" fw={600} c={item.danger ? 'red.7' : undefined}>
                                {item.id === 'link' && copied ? t('projects.actions.linkCopied') : t(`projects.v2.action.${item.id}`)}
                            </Text>
                            <Text size="xs" c="dimmed">{t(`projects.v2.hint.${item.id}`)}</Text>
                        </Menu.Item>
                    </Box>
                ))}
            </Menu.Dropdown>
        </Menu>
    );
}

// TileButtons: the primary action (filled), the second one (outlined) and "Mehr". actions defaults to the tile's; nothing to show draws nothing. With details, a "Details" button that opens the side panel stands in for "Mehr" (tiles and rows: the panel holds everything the menu would).
export function TileButtons({ model, acts, actions = model.actions, size = 'sm', grow = true, details = false }) {
    const { t } = useTranslation();
    const { primary, secondary, menu } = actions;
    const showDetails = details && tileHasDetails(actions);
    if (!primary && !secondary && (details ? !showDetails : menu.length === 0)) return null;
    return (
        <Group gap="xs" wrap="wrap">
            {primary && <Button size={size} style={grow ? { flex: '1 0 auto' } : undefined} color={primary === 'decide' ? COLOR.attention : undefined} onClick={() => acts.run(primary)}>{t(`projects.v2.action.${primary}`)}</Button>}
            {secondary && <Button size={size} variant="outline" style={grow ? { flex: '1 0 auto' } : undefined} onClick={() => acts.run(secondary)}>{t(`projects.v2.action.${secondary}`)}</Button>}
            {details
                ? showDetails && <Button size={size} variant="default" onClick={() => acts.run('details')}>{t('projects.v2.action.details')}</Button>
                : <MoreMenu items={menu} run={acts.run} copied={acts.copied} size={size} />}
        </Group>
    );
}

// TileFlag is the one chip of a tile.
function TileFlag({ flag }) {
    const { t } = useTranslation();
    if (!flag) return null;
    return <Badge size="sm" variant="light" color={flag.color} tt="none">{t(`projects.v2.flag.${flag.key}`, { name: flag.name })}</Badge>;
}

// TileBar is one quantity: used of granted, orange from 80 %; without a measurement only what is granted.
export function TileBar({ bar }) {
    const { t } = useTranslation();
    const unlimited = bar.limit === UNLIMITED_QUOTA;
    const measured = typeof bar.used === 'number';
    const limitText = unlimited ? '∞' : formatCount(t, bar.limit);
    const unit = resourceUnitName(t, bar.resource);
    // A consumption resource is consumed per window: its limit is "up to so much per 30 days".
    const per = isConsumption(bar.resource) && bar.resource.window ? ` ${t('projects.v2.perWindow', { window: windowName(t, bar.resource.window) })}` : '';
    return (
        <Stack gap={2}>
            <Group justify="space-between" wrap="nowrap" gap="xs">
                <Text size="xs" c="dimmed" truncate>{resourceName(t, bar.resource)}</Text>
                <Text size="xs" fw={bar.high ? 600 : 500} c={bar.high ? 'orange.8' : undefined} style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {measured ? t('projects.v2.usedOf', { used: formatCount(t, bar.used), limit: limitText }) : limitText}{unit ? ` ${unit}` : ''}{per}
                </Text>
            </Group>
            {measured && !unlimited && <Progress size="xs" value={Math.min(100, (bar.share ?? 0) * 100)} color={bar.high ? 'orange' : 'blue'} />}
        </Stack>
    );
}

// KindLine is the small line above a name saying what the project is. It is left out for a project of only the service whose page it is on (the page says it already); projects of several services keep it. The side panel's title always has it (kindLabel).
function KindLine({ model }) {
    const { t } = useTranslation();
    if (model.kindOnPage) return null;
    return <Text size="10px" fw={600} c="dimmed" tt="uppercase" style={{ letterSpacing: '0.06em' }}>{kindLabel(t, model)}</Text>;
}

function kindLabel(t, model) {
    return model.allKinds.length ? model.allKinds.map(k => t(`projects.v2.kind.${k}`)).join(' · ') : t('projects.v2.kind.none');
}

function endText(t, node) {
    return node.termination_date ? t('projects.v2.until', { date: formatDate(node.termination_date) }) : t('projects.v2.noEnd');
}

// BudgetsText names who pays: "Budget ZWR" or "Budgets A + B", the whole path of each on hover, one line per budget (a multiline tooltip folds a newline into a space, so each path is an element of its own). compact leaves the word out (the list column has its heading).
function BudgetsText({ model, compact }) {
    const { t } = useTranslation();
    const { budgets, budgetPaths } = model;
    if (!budgets.length) return null;
    const names = budgets.join(' + ');
    return (
        <Tooltip label={<Stack gap={2}>{budgetPaths.map((path, i) => <Text key={i} size="xs" c="inherit">{path}</Text>)}</Stack>} multiline w={280} withArrow openDelay={200}>
            <span tabIndex={0}>{compact ? names : t('projects.v2.paidBy', { count: budgets.length, budgets: names })}</span>
        </Tooltip>
    );
}

// MetaLine is the one line of facts: end, who pays, members.
function MetaLine({ model }) {
    const { t } = useTranslation();
    const { node, budgets, members, memberView, active } = model;
    const parts = [
        endText(t, node),
        budgets.length ? <BudgetsText key="budgets" model={model} /> : null,
        memberView ? t('projects.v2.othersMembers', { count: node.members_hidden ?? 0 }) : t('projects.v2.members', { count: members }),
    ].filter(Boolean);
    return (
        <Text size="xs" c="dimmed">
            {parts.map((p, i) => <span key={i}>{i > 0 && ' · '}{p}</span>)}
            {active && (
                <>
                    {parts.length > 0 && ' · '}
                    <Anchor component={Link} href={`~${active.href}`} size="xs">{t('projects.v2.activeOwn', { count: active.count })}</Anchor>
                </>
            )}
        </Text>
    );
}

// ProjectTile is one project as a card. ctx: what useTileModel needs of it.
export function ProjectTile({ node, ctx, onAction, onOpen, marked = false }) {
    const { t } = useTranslation();
    const model = useTileModel(node, ctx);
    const acts = useTileActs(model, { onAction, onOpen });
    return (
        <Card withBorder radius="md" padding="md" id={`project-${model.node.id}`}
            style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%', ...(marked ? { outline: `2px solid var(--mantine-color-${COLOR.attention}-5)` } : {}) }}>
            <Stack gap={0}>
                <Group gap="xs" wrap="wrap">
                    <KindLine model={model} />
                    <TileFlag flag={model.flag} />
                    <AutoCreatedBadge node={model.node} />
                </Group>
                <UnstyledButton onClick={() => onOpen(model.node, 'overview')} aria-label={t('projects.v2.openPanel', { name: model.title })}>
                    <Text fw={600} size="md" lh={1.3}>{model.title}</Text>
                </UnstyledButton>
            </Stack>
            <Stack gap={6} style={{ flex: 1 }}>
                {model.bars.map(b => <TileBar key={b.resource.id} bar={b} />)}
                {model.bars.length === 0 && (model.summary || !model.onlyRates) && <Text size="xs" c="dimmed">{model.summary || t('projects.v2.nothingYet')}</Text>}
            </Stack>
            <MetaLine model={model} />
            <TileButtons model={model} acts={acts} size="xs" details />
        </Card>
    );
}

// RowButtons are the buttons of a row of the list: one under the other, each as wide as the column, always in the same order (primary, second, "Details"), so they stand at the same place from row to row whether a row has two or three.
export function RowButtons({ actions, run }) {
    const { t } = useTranslation();
    const buttons = rowButtons(actions);
    if (!buttons.length) return null;
    return (
        <Stack gap={4}>
            {buttons.map(b => (
                <Button key={b.id} size="xs" fullWidth variant={b.variant} color={b.id === 'decide' ? COLOR.attention : undefined} onClick={() => run(b.id)}>
                    {t(`projects.v2.action.${b.id}`)}
                </Button>
            ))}
        </Stack>
    );
}

// LIST_COLS are the fixed widths of the list's columns (the project takes the rest), so end, who pays, usage and buttons begin at the same place in every row.
const LIST_COLS = { end: 130, paidFrom: 170, usage: 230, actions: 180 };

// ProjectRow is one project as a row of the list.
function ProjectRow({ node, ctx, onAction, onOpen, marked }) {
    const { t } = useTranslation();
    const model = useTileModel(node, ctx);
    const acts = useTileActs(model, { onAction, onOpen });
    // One row reads like a small tile: the kind above the name, the chip; then end, who pays, up to three bars in the catalogue's order and the buttons one under the other.
    return (
        <Table.Tr id={`project-${model.node.id}`} style={marked ? { outline: `2px solid var(--mantine-color-${COLOR.attention}-5)` } : undefined}>
            <Table.Td style={{ verticalAlign: 'top', overflowWrap: 'anywhere' }}>
                <Group gap="xs" wrap="wrap">
                    <KindLine model={model} />
                    <TileFlag flag={model.flag} />
                    <AutoCreatedBadge node={model.node} size="xs" />
                </Group>
                <UnstyledButton onClick={() => onOpen(model.node, 'overview')}><Text fw={600} size="sm">{model.title}</Text></UnstyledButton>
            </Table.Td>
            <Table.Td style={{ verticalAlign: 'top' }}><Text size="sm">{endText(t, model.node)}</Text></Table.Td>
            <Table.Td style={{ verticalAlign: 'top', overflowWrap: 'anywhere' }}><Text size="sm">{model.budgets.length ? <BudgetsText model={model} compact /> : '–'}</Text></Table.Td>
            <Table.Td style={{ verticalAlign: 'top' }}>
                {model.rowBars.length > 0
                    ? <Stack gap={6}>{model.rowBars.map(b => <TileBar key={b.resource.id} bar={b} />)}</Stack>
                    : <Text size="xs" c="dimmed">{model.summary || '–'}</Text>}
            </Table.Td>
            <Table.Td style={{ verticalAlign: 'top' }}><RowButtons actions={model.actions} run={acts.run} /></Table.Td>
        </Table.Tr>
    );
}

// ProjectsBoard lays the tiles out as cards or as a list. nodes: the projects in their order; ctxOf(node): what useTileModel needs of each; marked: the id a link names.
export function ProjectsBoard({ nodes, ctxOf, view, onAction, onOpen, marked }) {
    const { t } = useTranslation();
    if (view === 'list') {
        return (
            <Table.ScrollContainer minWidth={900}>
                <Table verticalSpacing="md" highlightOnHover style={{ tableLayout: 'fixed' }}>
                    <Table.Thead>
                        <Table.Tr>
                            <Table.Th>{t('projects.v2.col.project')}</Table.Th>
                            <Table.Th w={LIST_COLS.end}>{t('projects.v2.col.end')}</Table.Th>
                            <Table.Th w={LIST_COLS.paidFrom}>{t('projects.v2.col.paidFrom')}</Table.Th>
                            <Table.Th w={LIST_COLS.usage}>{t('projects.v2.col.usage')}</Table.Th>
                            <Table.Th w={LIST_COLS.actions} />
                        </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                        {nodes.map(n => <ProjectRow key={n.id} node={n} ctx={ctxOf(n)} onAction={onAction} onOpen={onOpen} marked={n.id === marked} />)}
                    </Table.Tbody>
                </Table>
            </Table.ScrollContainer>
        );
    }
    return (
        // As many columns as fit with room for the three buttons in one row.
        <Box style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 360px), 1fr))', gap: 'var(--mantine-spacing-md)' }}>
            {nodes.map(n => <ProjectTile key={n.id} node={n} ctx={ctxOf(n)} onAction={onAction} onOpen={onOpen} marked={n.id === marked} />)}
        </Box>
    );
}

// ProjectPanel is the side panel of a project: its head (kind, end, name, purpose, the tile's buttons) and five tabs — overview, allocations, members, usage, history — built from the contents of the project's dialogs.
// node: the project shown, null while the panel is closed; ctx as for a tile.
// The panel and its overlay sit below the header (AppShell's offset, a z-index under its 100): with the overlay over the whole page a click into the menu only closed the panel and did not navigate (found 18.12.2026, ?project= opens the panel and "Objektspeicher" stayed on the page).
const BELOW_HEADER = { top: 'var(--app-shell-header-offset, 0rem)' };
export function ProjectPanel({ node, ctx, tab, onTab, onClose, onAction, onOpen }) {
    return (
        <Drawer opened={!!node} onClose={onClose} position="right" size={640} padding="lg" zIndex={90} styles={{ overlay: BELOW_HEADER, inner: BELOW_HEADER }} title={node ? <PanelTitle node={node} ctx={ctx} /> : null}>
            {node && <PanelBody node={node} ctx={ctx} tab={tab} onTab={onTab} onAction={onAction} onOpen={onOpen} />}
        </Drawer>
    );
}

function PanelTitle({ node, ctx }) {
    const { t } = useTranslation();
    const model = useTileModel(node, ctx);
    return <Text size="xs" fw={600} c="dimmed" tt="uppercase" style={{ letterSpacing: '0.06em' }}>{kindLabel(t, model)} · {endText(t, node)}</Text>;
}

function PanelBody({ node, ctx, tab, onTab, onAction, onOpen }) {
    const { t } = useTranslation();
    const model = useTileModel(node, ctx);
    const acts = useTileActs(model, { onAction, onOpen });
    const [extras, setExtras] = useState(false);
    const capCatalog = useProjectConfig()?.caps ?? [];
    const { resources = [], managedIds = null, isRoot = false } = ctx;
    const tabs = PANEL_TABS.filter(id => id !== 'history' || !model.memberView);
    return (
            <>
                <Stack gap="md">
                    <Stack gap={6}>
                        <Group gap="xs"><Text fw={700} size="xl" lh={1.25}>{model.title}</Text><TileFlag flag={model.flag} /><AutoCreatedBadge node={node} /></Group>
                        {model.description && <Text size="sm" c="dimmed">{model.description}</Text>}
                    </Stack>
                    {/* Only what no tab covers: details, usage, members and history are the tabs right below. */}
                    <TileButtons model={model} acts={acts} actions={panelActions(model.actions)} grow={false} />
                    <Tabs value={tab} onChange={(v) => v && onTab(v)} keepMounted={false}>
                        <Tabs.List>
                            {tabs.map(id => <Tabs.Tab key={id} value={id}>{t(`projects.v2.tab.${id}`)}</Tabs.Tab>)}
                        </Tabs.List>
                        <Tabs.Panel value="overview" pt="md">
                            <Stack gap="lg">
                                <Box><ProjectResourcesNow node={node} resources={resources} /></Box>
                                <PendingChange node={node} resources={resources} />
                                <Table withRowBorders={false} verticalSpacing={6}>
                                    <Table.Tbody>
                                        {model.owner && <Table.Tr><Table.Td w={150}><Text size="sm" c="dimmed">{t('projects.v2.fact.owner')}</Text></Table.Td><Table.Td><PersonBadge email={model.owner} size="sm" /></Table.Td></Table.Tr>}
                                        <Table.Tr>
                                            <Table.Td><Text size="sm" c="dimmed">{t('projects.v2.fact.paidFrom')}</Text></Table.Td>
                                            <Table.Td><Text size="sm">{model.budgets.join(' + ') || '–'} {model.allocations.length > 0 && <Anchor component="button" size="sm" onClick={() => onTab('allocations')}>· {t('projects.v2.fact.seeAllocations')}</Anchor>}</Text></Table.Td>
                                        </Table.Tr>
                                        <Table.Tr>
                                            <Table.Td><Text size="sm" c="dimmed">{t('projects.v2.fact.members')}</Text></Table.Td>
                                            <Table.Td>{model.memberView ? <MemberSummary node={node} /> : <Text size="sm">{t('projects.v2.members', { count: model.members })} <Anchor component="button" size="sm" onClick={() => onTab('members')}>· {t('projects.v2.fact.manage')}</Anchor></Text>}</Table.Td>
                                        </Table.Tr>
                                        {node.created_at && <Table.Tr><Table.Td><Text size="sm" c="dimmed">{t('projects.v2.fact.created')}</Text></Table.Td><Table.Td><Text size="sm">{formatDate(node.created_at)}</Text></Table.Td></Table.Tr>}
                                    </Table.Tbody>
                                </Table>
                                {/* The caps its budgets set (release times, local storage, batch jobs), read-only; models and rate limits are resources and stand above. Changed in the budget, not here. */}
                                <ProjectCaps catalog={capCatalog} values={node.inherited_caps} kinds={model.kinds} title={t('projects.v2.limits')} />
                                {/* Folded: the way to the batch jobs and what the project is booked to (its attributes, sent only to those who look after it). */}
                                {(model.jobsHref || hasAttributes(node)) && (
                                    <Stack gap={6}>
                                        <UnstyledButton onClick={() => setExtras(v => !v)} aria-expanded={extras}>
                                            <Group gap={6}>{extras ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<Text size="sm" fw={600}>{t('projects.v2.extras')}</Text></Group>
                                        </UnstyledButton>
                                        {extras && model.jobsHref && <Anchor size="sm" onClick={() => acts.run('jobs')}>{t('projects.v2.action.jobs')}</Anchor>}
                                        {extras && hasAttributes(node) && <AttributesView node={node} />}
                                    </Stack>
                                )}
                            </Stack>
                        </Tabs.Panel>
                        <Tabs.Panel value="allocations" pt="md">
                            <AllocationList project={node} resources={resources} holder={model.holder} managedIds={managedIds} isRoot={isRoot}
                                onAction={model.memberView ? undefined : onAction} all={liveAllocations(node).length === 0} />
                        </Tabs.Panel>
                        <Tabs.Panel value="members" pt="md">
                            <Stack>
                                <AccessTab node={node} resources={resources} />
                                {!model.memberView && model.actions && (model.actions.primary === 'edit' || model.actions.secondary === 'edit') && (
                                    <Button variant="light" w="fit-content" onClick={() => onAction?.('change', node)}>{t('projects.v2.editMembers')}</Button>
                                )}
                            </Stack>
                        </Tabs.Panel>
                        <Tabs.Panel value="usage" pt="md"><ProjectConsumption node={node} resources={resources} /></Tabs.Panel>
                        {!model.memberView && (
                            <Tabs.Panel value="history" pt="md">
                                <Stack><NodeFacts node={node} /><SyncErrorDetails node={node} resources={resources} /><NodeHistoryPanel node={node} resources={resources} /></Stack>
                            </Tabs.Panel>
                        )}
                    </Tabs>
                </Stack>
            </>
    );
}
