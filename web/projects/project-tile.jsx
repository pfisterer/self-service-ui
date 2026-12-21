import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useTranslation } from 'react-i18next';
import { useClipboard } from '@mantine/hooks';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { Anchor, Badge, Box, Button, Card, Group, Menu, Progress, Stack, Table, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { formatDate } from '../format-date.js';
import { useProjectConfig } from './projects.jsx';
import { useAuth } from '/providers/auth.jsx';
import { useAiAreasVisible } from '/ai-areas.jsx';
import { overleafUrl } from '/features.js';
import { AutoCreatedBadge } from './component-common.jsx';
import { allocationNode } from './component-allocations.jsx';
import { budgetPathText } from './component-budget-path.jsx';
import {
    COLOR, UNLIMITED_QUOTA, deletesOnRequest, deletionRequested, expiryTone, getAuthUserEmail, holdsProject, isMemberView, isProvisioning, isRetired,
    liveAllocations, managesAllocation, measuredUse, nodeTitle, openstackProjectUrl, openstackSide, overageEntries, ownerEmail, projectActions, projectKinds,
    formatCount, isConsumption, isRate, resourceName, resourceSummaryText, resourceUnitName, windowName,
} from './util-project.jsx';
import { LIMITS_TAB, listBars, rowButtons, tileActions, tileBars, tileFlag, tileKind } from './util-tile.js';

// The unified project tile and what belongs to it: the list row and the "Mehr" menu. One shape for every kind: the kind, a chip only where something differs, the name (opening the project's one dialog: the edit dialog for those who may change it, the read-only one for everyone else), at most three bars, one line of facts, two buttons and the clouds.yaml where there is one, the dialog's button with an arrow to the rest ("Mehr"). The decisions are in util-tile.js.

// useTileModel gathers what a tile and a row show of one project. ctx: resources (of the page), filter (the page's kind or 'all'), perspective ('owner' or 'member'), start (where a workspace starts, relative to /workspaces), jobsHref (the project's batch jobs), clouds (whether the viewer gets a clouds.yaml for it: the tile's button opens its dialog), tofu (whether OpenTofu can be set up: the button becomes the "CLI" menu), active ({ count, href } of the viewer's own running workspaces), envBuild, managedIds, isRoot.
export function useTileModel(node, ctx) {
    const { t } = useTranslation();
    const config = useProjectConfig();
    const { user } = useAuth();
    const { llmArea } = useAiAreasVisible();
    const { resources = [], allResources = resources, filter = 'all', perspective = 'owner', start = null, jobsHref = null, clouds = null, tofu = false, active = null, envBuild = null, managedIds = null, isRoot = false } = ctx;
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
        jobs: !!jobsHref, clouds, tofu, llm: projectKinds(node, allResources).includes('llm'), decide: !!decideOn, releasable, usage, memberView,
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

// useTileActs turns the action ids of a tile into what they do. onAction(action, node, tab) is the view's: it opens the dialogs. Usage, members and history open the project's one dialog on that tab: the edit dialog ('change') for those who may change the project, the read-only one ('details', whose members tab is 'access') for everyone else.
export function useTileActs(model, { onAction }) {
    const [, navigate] = useLocation();
    const clipboard = useClipboard({ timeout: 1500 });
    const { node, decideOn, openstackUrl, overleaf, start, jobsHref } = model;
    const editable = model.actions?.open === 'edit';
    const openOn = (tab) => onAction?.(editable ? 'change' : 'details', node, tab);
    const run = (id) => {
        switch (id) {
            case 'openstack': window.open(openstackUrl, '_blank', 'noopener'); break;
            case 'start': navigate(`~/workspaces${start}`); break;
            case 'keys': navigate('~/llm/keys'); break;
            case 'overleaf': window.open(overleaf, '_blank', 'noopener'); break;
            case 'jobs': navigate(`~${jobsHref}`); break;
            case 'clouds': onAction?.('clouds', node); break;
            case 'opentofu': onAction?.('opentofu', node); break;
            case 'decide': onAction?.('decide', decideOn ? allocationNode(decideOn, node) : node); break;
            case 'edit': onAction?.('change', node); break;
            case 'limits': onAction?.('change', node, LIMITS_TAB); break;
            case 'details': onAction?.('details', node); break;
            case 'usage': openOn('usage'); break;
            case 'members': openOn(editable ? 'members' : 'access'); break;
            case 'history': openOn('history'); break;
            case 'link': clipboard.copy(`${window.location.origin}/projects?project=${encodeURIComponent(node.id)}`); break;
            default: onAction?.(id, node);
        }
    };
    return { run, copied: clipboard.copied };
}

// MenuEntries are the entries of the menu behind a dialog button's arrow: each with a short explanation, the dangerous ones red behind a divider.
function MenuEntries({ items, run, copied }) {
    const { t } = useTranslation();
    const firstDanger = items.findIndex(i => i.danger);
    return items.map((item, i) => (
        <Box key={item.id}>
            {i === firstDanger && i > 0 && <Menu.Divider />}
            <Menu.Item color={item.danger ? 'red' : undefined} onClick={() => run(item.id)} closeMenuOnClick={item.id !== 'link'}>
                <Text size="sm" fw={600} c={item.danger ? 'red.7' : undefined}>
                    {item.id === 'link' && copied ? t('projects.actions.linkCopied') : t(`projects.v2.action.${item.id}`)}
                </Text>
                <Text size="xs" c="dimmed">{t(`projects.v2.hint.${item.id}`)}</Text>
            </Menu.Item>
        </Box>
    ));
}

// EXTERNAL are the actions that open another site in a new tab: they carry the external-link icon.
const EXTERNAL = new Set(['openstack', 'overleaf']);

// ActionButton is one button of a tile or a row. The button of the project's dialog ("Bearbeiten" or "Details", actions.open) carries the rest of the actions: a split button whose arrow opens them as a menu, labelled "Mehr" for screen readers. With dropdown (action ids) the whole button opens them as a menu ("CLI"). Without either it is a plain button. style and fullWidth size the whole. compact (the tile, where three buttons share one row): the short label where there is one ("OpenStack" for "In OpenStack öffnen"), the full one on hover.
export function ActionButton({ id, variant = 'filled', size = 'sm', style, fullWidth = false, compact = false, menu = [], dropdown = [], run, copied }) {
    const { t } = useTranslation();
    const [opened, setOpened] = useState(false);
    const color = id === 'decide' ? COLOR.attention : undefined;
    const full = t(`projects.v2.action.${id}`);
    const label = compact ? t(`projects.v2.short.${id}`, { defaultValue: full }) : full;
    const title = id === 'clouds' ? t(`projects.v2.hint.${id}`) : label !== full ? full : undefined;
    const icon = EXTERNAL.has(id) ? <ExternalLink size={14} /> : undefined;
    if (dropdown.length) {
        return (
            <Menu opened={opened} onChange={setOpened} position="bottom-end" width={270} shadow="md" withinPortal>
                <Menu.Target>
                    <Button size={size} variant={variant} style={style} fullWidth={fullWidth} title={t(`projects.v2.hint.${id}`)} rightSection={<ChevronDown size={14} />} aria-haspopup="menu">{label}</Button>
                </Menu.Target>
                <Menu.Dropdown>
                    <MenuEntries items={dropdown.map(d => ({ id: d, danger: false }))} run={run} copied={copied} />
                </Menu.Dropdown>
            </Menu>
        );
    }
    if (!menu.length) return <Button size={size} variant={variant} color={color} style={style} fullWidth={fullWidth} title={title} rightSection={icon} onClick={() => run(id)}>{label}</Button>;
    // The arrow is a button of its own, set off by a line: on a filled button the two would otherwise read as one.
    const divider = variant === 'filled' ? '1px solid rgba(255, 255, 255, 0.5)' : undefined;
    return (
        <Button.Group style={{ ...style, ...(fullWidth ? { width: '100%' } : {}) }}>
            <Button size={size} variant={variant} color={color} style={{ flex: '1 1 auto' }} title={title} rightSection={icon} onClick={() => run(id)}>{label}</Button>
            <Menu opened={opened} onChange={setOpened} position="bottom-end" width={270} shadow="md" withinPortal>
                <Menu.Target>
                    <Button size={size} variant={variant} color={color} px={8} style={divider ? { borderLeft: divider } : undefined} aria-label={t('projects.v2.more')} title={t('projects.v2.more')} aria-haspopup="menu"><ChevronDown size={14} /></Button>
                </Menu.Target>
                <Menu.Dropdown>
                    <MenuEntries items={menu} run={run} copied={copied} />
                </Menu.Dropdown>
            </Menu>
        </Button.Group>
    );
}

// TileButtons: the primary action (filled), the second one (outlined) and the clouds.yaml (where there is one), in one row, each as wide as its label with the short labels (compact); the button of the project's dialog carries the menu of the rest. actions defaults to the tile's; nothing to show draws nothing.
export function TileButtons({ model, acts, actions = model.actions, size = 'sm' }) {
    const { primary, secondary, extra = null, extraMenu = [], open, menu } = actions;
    if (!primary && !secondary && !extra) return null;
    const button = (id, variant) => (
        <ActionButton key={id} id={id} variant={variant} size={size} compact menu={id === open ? menu : []} dropdown={id === extra ? extraMenu : []} run={acts.run} copied={acts.copied} />
    );
    return (
        <Group gap="xs" wrap="wrap">
            {primary && button(primary, 'filled')}
            {secondary && button(secondary, 'outline')}
            {extra && button(extra, 'default')}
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

// KindLine is the small line above a name saying what the project is. It is left out for a project of only the service whose page it is on (the page says it already); projects of several services keep it.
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
export function ProjectTile({ node, ctx, onAction, marked = false }) {
    const { t } = useTranslation();
    const model = useTileModel(node, ctx);
    const acts = useTileActs(model, { onAction });
    return (
        <Card withBorder radius="md" padding="md" id={`project-${model.node.id}`}
            style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%', ...(marked ? { outline: `2px solid var(--mantine-color-${COLOR.attention}-5)` } : {}) }}>
            <Stack gap={0}>
                <Group gap="xs" wrap="wrap">
                    <KindLine model={model} />
                    <TileFlag flag={model.flag} />
                    <AutoCreatedBadge node={model.node} />
                </Group>
                <UnstyledButton onClick={() => acts.run(model.actions.open)} aria-label={t('projects.v2.openPanel', { name: model.title })}>
                    <Text fw={600} size="md" lh={1.3}>{model.title}</Text>
                </UnstyledButton>
            </Stack>
            <Stack gap={6} style={{ flex: 1 }}>
                {model.bars.map(b => <TileBar key={b.resource.id} bar={b} />)}
                {model.bars.length === 0 && (model.summary || !model.onlyRates) && <Text size="xs" c="dimmed">{model.summary || t('projects.v2.nothingYet')}</Text>}
            </Stack>
            <MetaLine model={model} />
            <TileButtons model={model} acts={acts} size="xs" />
        </Card>
    );
}

// RowButtons are the buttons of a row of the list: one under the other, each as wide as the column, always in the same order (primary, second, clouds.yaml), so they stand at the same place from row to row; the button of the project's dialog carries the menu of the rest, as on the tile.
export function RowButtons({ actions, run, copied }) {
    const buttons = rowButtons(actions);
    if (!buttons.length) return null;
    return (
        <Stack gap={4}>
            {buttons.map(b => (
                <ActionButton key={b.id} id={b.id} variant={b.variant} size="xs" fullWidth menu={b.id === actions.open ? actions.menu : []} dropdown={b.id === actions.extra ? actions.extraMenu ?? [] : []} run={run} copied={copied} />
            ))}
        </Stack>
    );
}

// LIST_COLS are the fixed widths of the list's columns (the project takes the rest), so end, who pays, usage and buttons begin at the same place in every row.
const LIST_COLS = { end: 130, paidFrom: 170, usage: 230, actions: 180 };

// ProjectRow is one project as a row of the list.
function ProjectRow({ node, ctx, onAction, marked }) {
    const { t } = useTranslation();
    const model = useTileModel(node, ctx);
    const acts = useTileActs(model, { onAction });
    // One row reads like a small tile: the kind above the name, the chip; then end, who pays, up to three bars in the catalogue's order and the buttons one under the other.
    return (
        <Table.Tr id={`project-${model.node.id}`} style={marked ? { outline: `2px solid var(--mantine-color-${COLOR.attention}-5)` } : undefined}>
            <Table.Td style={{ verticalAlign: 'top', overflowWrap: 'anywhere' }}>
                <Group gap="xs" wrap="wrap">
                    <KindLine model={model} />
                    <TileFlag flag={model.flag} />
                    <AutoCreatedBadge node={model.node} size="xs" />
                </Group>
                <UnstyledButton onClick={() => acts.run(model.actions.open)}><Text fw={600} size="sm">{model.title}</Text></UnstyledButton>
            </Table.Td>
            <Table.Td style={{ verticalAlign: 'top' }}><Text size="sm">{endText(t, model.node)}</Text></Table.Td>
            <Table.Td style={{ verticalAlign: 'top', overflowWrap: 'anywhere' }}><Text size="sm">{model.budgets.length ? <BudgetsText model={model} compact /> : '–'}</Text></Table.Td>
            <Table.Td style={{ verticalAlign: 'top' }}>
                {model.rowBars.length > 0
                    ? <Stack gap={6}>{model.rowBars.map(b => <TileBar key={b.resource.id} bar={b} />)}</Stack>
                    : <Text size="xs" c="dimmed">{model.summary || '–'}</Text>}
            </Table.Td>
            <Table.Td style={{ verticalAlign: 'top' }}><RowButtons actions={model.actions} run={acts.run} copied={acts.copied} /></Table.Td>
        </Table.Tr>
    );
}

// ProjectsBoard lays the tiles out as cards or as a list. nodes: the projects in their order; ctxOf(node): what useTileModel needs of each; marked: the id a link names.
export function ProjectsBoard({ nodes, ctxOf, view, onAction, marked }) {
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
                        {nodes.map(n => <ProjectRow key={n.id} node={n} ctx={ctxOf(n)} onAction={onAction} marked={n.id === marked} />)}
                    </Table.Tbody>
                </Table>
            </Table.ScrollContainer>
        );
    }
    return (
        // As many columns as fit with room for the three buttons in one row.
        <Box style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 360px), 1fr))', gap: 'var(--mantine-spacing-md)' }}>
            {nodes.map(n => <ProjectTile key={n.id} node={n} ctx={ctxOf(n)} onAction={onAction} marked={n.id === marked} />)}
        </Box>
    );
}
