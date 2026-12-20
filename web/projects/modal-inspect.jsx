import { useState } from 'react';
import { AlertCircle, Archive, ArrowRight, ArrowRightLeft, CalendarMinus, Check, FileText, FolderInput, Gift, LogOut, Pencil, Rocket, Tags, Trash2, Users, X } from 'lucide-react';
import { Badge, Box, Button, Group, Modal, Paper, Stack, Table, Text, Timeline } from '@mantine/core';
import { DIALOG_SIZE, DIALOG_STYLES, DialogFooter, FormTabs } from './component-form-modal.jsx';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { MemberSummary, NodeChangesDiff, NodeStatusBadge, QuotaBadges, TokenBadgeList, UserRoleBadgeList } from './component-common.jsx';
import { autoApproveFacts, effectiveLimit, formatRelativeDate, isBudget, nodeTitle, ownerEmail, statusLabel, measuredUse, openstackSide, projectKinds, isMemberView } from './util-project.jsx';
import { ProjectResources, SyncErrorDetails } from './component-project-resources.jsx';
import { ExhaustedAboveHint } from './component-exhausted-above.jsx';
import { formatDateTime } from '../format-date.js';
import { UsagePanel } from './component-usage.jsx';
import { AttributesView, hasAttributes } from './component-node-attributes.jsx';
import { ExternalGroups } from './component-external-groups.jsx';
import { capHistory } from './util-caps.js';
import { useProjectConfig } from './projects.jsx';
import { LlmLimitHints } from './component-llm-limits.jsx';
import { AllocationList } from './component-allocations.jsx';
import { ProjectCaps } from './component-caps.jsx';

dayjs.extend(relativeTime);

// NodeInspectModal is the read-only form of the one dialog a node has: whoever
// may change a node gets its edit dialog, everyone else this, with the same
// tabs in the same order — the edit dialog's own with a summary in place of
// the fields, then History and Usage (nodeExtraTabs), which both share.

export const TAB_DETAILS = 'details';
export const TAB_HISTORY = 'history';
export const TAB_USAGE = 'usage';
export const TAB_ATTRIBUTES = 'attributes';
const TAB_RESOURCES = 'resources';
const TAB_ACCESS = 'access';
const TAB_AUTO_APPROVE = 'auto-approve';

// The icon for each lifecycle event the backend records. The words live in the
// translations under projects.inspect.events.<event>; an event we have no icon
// for is one we have no words for either, and both fall back below.
const EVENT_ICON = {
    created: FileText,
    approved: Check,
    rejected: X,
    change_requested: ArrowRight,
    change_rejected: X,
    amended: Pencil,
    updated: Pencil,
    released: LogOut,
    reparented: FolderInput,
    owner_transferred: ArrowRightLeft,
    promote_requested: Rocket,
    end_shortened: CalendarMinus,
    term_shortened: CalendarMinus,
    allocation_set: Gift,
    allocation_removed: Gift,
    // allocation_leaves: a project's allocations come and go; one the project was extended without ends at its own date, and waiting for all is all or nothing.
    allocation_added: Gift,
    allocation_ended: Gift,
    ends_alone: CalendarMinus,
    rejected_with_project: X,
    members_changed: Users,
    // From the first form of allocation_leaves (expiry marks), kept so old entries keep their label.
    expired: CalendarMinus,
    shortened: CalendarMinus,
    budget_deleted: Trash2,
    attributes_changed: Tags,
    external_group_removed: Users,
    archived: Archive,
    deletion_requested: Trash2,
};

// One label/value row of the details table.
function Row({ label, children }) {
    return (
        <Table.Tr>
            <Table.Td w={160}><Text size="xs" c="dimmed">{label}</Text></Table.Td>
            <Table.Td>{typeof children === 'string' ? <Text size="sm">{children}</Text> : children}</Table.Td>
        </Table.Tr>
    );
}

// The read-only tabs mirror the edit dialogs' tabs — same names, same order —
// so the one dialog reads the same whether or not the viewer may change it.

// Section is one labelled block of a read-only tab.
function Section({ label, children }) {
    return (
        <div>
            <Text size="xs" fw={600} c="dimmed" mb="4">{label}</Text>
            {children}
        </div>
    );
}

// DetailsTab: what it is for, whose it is, until when — and, while a change
// waits, what it would change.
function DetailsTab({ node, resources }) {
    const { t } = useTranslation();
    return (
        <Stack>
            <Table withRowBorders={false} verticalSpacing="4">
                <Table.Tbody>
                    <Row label={t('projects.inspect.name')}>{nodeTitle(node)}</Row>
                    {node.reason && <Row label={t('projects.inspect.purpose')}>{node.reason}</Row>}
                    {!isBudget(node) && ownerEmail(node) && <Row label={t('projects.fact.owner')}>{ownerEmail(node)}</Row>}
                    <Row label={t('projects.endDate.label')}>{node.termination_date ? formatRelativeDate(node.termination_date) : '—'}</Row>
                </Table.Tbody>
            </Table>
            <PendingChange node={node} resources={resources} />
            {!isBudget(node) && <BudgetCaps node={node} resources={resources} />}
        </Stack>
    );
}

// BudgetCaps is what applies to a project of the caps its budgets set (release times, local storage, batch jobs), read-only: changed in the budget, not in the project. Nothing where none applies. Shared with the project's edit dialog, on its Details tab.
export function BudgetCaps({ node, resources }) {
    const { t } = useTranslation();
    const catalog = useProjectConfig()?.caps ?? [];
    return <ProjectCaps catalog={catalog} values={node.inherited_caps} kinds={projectKinds(node, resources)} title={t('projects.v2.limits')} />;
}

// PendingChange is the full before/after diff while a change awaits approval (nothing otherwise).
function PendingChange({ node, resources }) {
    return (
        <NodeChangesDiff
            resources={resources}
            limitFrom={node.limit}
            limitTo={node.pending?.limit}
            dateFrom={node.termination_date}
            dateTo={node.pending?.termination_date}
            usersFrom={node.authorized_users}
            usersTo={node.pending?.authorized_users}
        />
    );
}

// ProjectResourcesNow is what a project holds: measured use of what it was granted where the services report it, the granted amounts otherwise, and the hints on an LLM project's limits.
function ProjectResourcesNow({ node, resources }) {
    return (
        <>
            {measuredUse(node)
                ? <ProjectResources node={node} resources={resources} quota={effectiveLimit(node, node.limit)} />
                : <QuotaBadges resources={resources} quota={node.limit} size="xs" />}
            <ExhaustedAboveHint node={node} resources={resources} />
            {projectKinds(node, resources).includes('llm') && (
                <Box mt="xs"><LlmLimitHints compact resources={resources} limit={effectiveLimit(node, node.limit)} /></Box>
            )}
        </>
    );
}

function ResourcesTab({ node, resources }) {
    const { t } = useTranslation();
    return (
        <Section label={isBudget(node) ? t('projects.inspect.resourceCap') : t('projects.fact.resources')}>
            {isBudget(node)
                ? <QuotaBadges resources={resources} quota={node.limit} size="xs" />
                : <ProjectResourcesNow node={node} resources={resources} />}
            {/* Who pays for what: every allocation, the ones that no longer count included (dimmed). */}
            {(node.allocations || []).length > 0 && (
                <Box mt="md">
                    <Text size="xs" c="dimmed" mb={4}>{t('projects.fact.paidFrom')}</Text>
                    <AllocationList project={node} resources={resources} all />
                </Box>
            )}
        </Section>
    );
}

// AccessTab: on a budget who runs it and who may ask; on a project who works
// in it.
export function AccessTab({ node, resources }) {
    const { t } = useTranslation();
    if (!isBudget(node) && isMemberView(node)) {
        // A member sees how many others work in it, not who.
        return (
            <Section label={t('projects.projectForm.access')}>
                <MemberSummary node={node} />
                <Text size="xs" c="dimmed" mt="6">{t('projects.memberView.hint')}</Text>
            </Section>
        );
    }
    if (!isBudget(node)) {
        return (
            <Stack>
                {/* The order of the edit dialog: access first, then admins. */}
                <Section label={t('projects.projectForm.access')}>
                    <UserRoleBadgeList users={node.authorized_users} kinds={projectKinds(node, resources)} />
                    {(!node.authorized_users || node.authorized_users.length === 0) && (
                        <Text size="xs" c="dimmed">{t('projects.inspect.ownerOnly')}</Text>
                    )}
                </Section>
                <ExternalGroups node={node} />
                {(node.admin_scope || []).length > 0 && (
                    <Section label={t('projects.projectForm.admins')}><TokenBadgeList tokens={node.admin_scope} /></Section>
                )}
            </Stack>
        );
    }
    return (
        <Stack>
            <Section label={t('projects.fact.managedBy')}>
                <TokenBadgeList tokens={node.admin_scope} emptyMessage={t('projects.inspect.managedByEmpty')} />
            </Section>
            <Section label={t('projects.forms.whoCanRequest')}>
                {/* The sub-budget rule restricts exactly these people, so it
                    reads as a line about them rather than as a separate fact.
                    With nobody listed there is nothing to restrict, and stating
                    the rule anyway contradicts the line above it. */}
                <TokenBadgeList tokens={node.eligible_requesters} emptyMessage={t('projects.fact.canRequestEmpty')} />
                {node.eligible_requesters?.length > 0 && (
                    <Text size="xs" c="dimmed" mt="6">
                        {node.allow_sub_budget_requests === false
                            ? t('projects.inspect.mayRequestProjects')
                            : t('projects.inspect.mayRequestProjectsAndBudgets')}
                    </Text>
                )}
            </Section>
        </Stack>
    );
}

function AutoApproveTab({ node, resources }) {
    const { t } = useTranslation();
    const autoApprove = autoApproveFacts(t, resources, node);
    if (!autoApprove) return <Text size="sm" c="dimmed">{t('projects.inspect.noAutoApprove')}</Text>;
    return (
        <Stack>
            <Section label={t('projects.fact.grantedAtOnce')}><Text size="xs" c="green.7">{autoApprove.grants}</Text></Section>
            <Section label={t('projects.fact.beyondThat')}><Text size="xs">{autoApprove.beyond}</Text></Section>
        </Stack>
    );
}

// NodeFacts is what the edit dialogs do not show as fields: status, who
// created it and when, its ID and where it runs at each provider. It heads
// their History tab.
export function NodeFacts({ node }) {
    const { t } = useTranslation();
    return (
        <Table withRowBorders={false} verticalSpacing="4">
            <Table.Tbody>
                <Row label={t('projects.inspect.status')}><NodeStatusBadge status={node.status} /></Row>
                {node.created_by && <Row label={t('projects.fact.createdBy')}>{node.created_by}</Row>}
                {node.created_at && <Row label={t('projects.inspect.created')}>{formatRelativeDate(node.created_at)}</Row>}
                <Row label={t('projects.inspect.id')}><Text size="xs" ff="monospace">{node.id}</Text></Row>
                {Object.entries(node.bindings || {}).filter(([, b]) => b.external_id || b.external_name).map(([provider, b]) => (
                    <Row key={provider} label={t(`projects.resources.provider.${provider}`, { defaultValue: provider })}>
                        <Text size="xs" ff="monospace">{[b.external_name, b.external_id].filter(Boolean).join(' · ')}</Text>
                    </Row>
                ))}
            </Table.Tbody>
        </Table>
    );
}

// showsUsage: a budget's consumption is its managers' business; a budget
// someone may only request from does not show it. A project shows it to
// everyone who sees the project, whatever area it is in.
const showsUsage = (node) => (isBudget(node) ? !node.request_only : true);

// ProjectConsumption is a project's "Consumption" tab: what it uses now of what it was granted, per resource (Cloud, Workspaces, LLM alike, as the services report it), and below the daily history where there is one (OpenStack).
export function ProjectConsumption({ node, resources }) {
    const { t } = useTranslation();
    const cloud = !!openstackSide(node).external_id;
    return (
        <Stack>
            <Section label={t('projects.consumption.now')}>
                {measuredUse(node)
                    ? <ProjectResources node={node} resources={resources} quota={effectiveLimit(node, node.limit)} />
                    : <Text size="xs" c="dimmed">{t('projects.consumption.notMeasured')}</Text>}
            </Section>
            {cloud && <Section label={t('projects.consumption.history')}><UsagePanel node={node} /></Section>}
        </Stack>
    );
}

// nodeExtraTabs are the read-only tabs the edit dialogs add after their own,
// in FormTabs' shape. The usage panel fetches, so it renders only while its
// tab is the active one.
export function nodeExtraTabs(t, node, resources, activeTab) {
    if (!node) return [];
    return [
        // What a project is booked to (each paying budget sets it on its allocation), sent only to those who look after it; read-only in both forms of the dialog. A budget's own are in its own dialog.
        ...(!isBudget(node) && hasAttributes(node) ? [{ value: TAB_ATTRIBUTES, label: t('projects.attributes.tab'), content: <AttributesView node={node} /> }] : []),
        // A member gets no history: it names who did what (the API leaves it out).
        ...(isMemberView(node) ? [] : [{
            value: TAB_HISTORY, label: t('projects.inspect.tabHistory'),
            content: <Stack><NodeFacts node={node} /><SyncErrorDetails node={node} resources={resources} /><NodeHistoryPanel node={node} resources={resources} /></Stack>,
        }]),
        ...(showsUsage(node) ? [{
            value: TAB_USAGE, label: t('projects.consumption.tab'),
            content: activeTab !== TAB_USAGE ? null
                : isBudget(node) ? <UsagePanel node={node} /> : <ProjectConsumption node={node} resources={resources} />,
        }] : []),
    ];
}

// NodeHistoryPanel shows a node's lifecycle as a timeline, newest first.
export function NodeHistoryPanel({ node, resources }) {
    const { t } = useTranslation();
    // The caps by their names, units and choices from the providers' catalogue; an id gone from it shows as itself.
    const capCatalog = useProjectConfig()?.caps ?? [];
    const history = node.history || [];

    if (history.length === 0) {
        return (
            <Paper p="md" withBorder>
                <Group gap="xs">
                    <AlertCircle size="18" />
                    <Text>{t('projects.inspect.noHistory')}</Text>
                </Group>
            </Paper>
        );
    }

    return (
        <Timeline active={history.length} bulletSize="24" lineWidth="2">
            {history.slice().reverse().map((h, i) => {
                const Icon = EVENT_ICON[h.event] ?? FileText;
                // An event the backend adds before this UI knows it shows its own
                // name rather than a blank line.
                const label = EVENT_ICON[h.event] ? t(`projects.inspect.events.${h.event}`) : h.event;
                return (
                    <Timeline.Item key={i} bullet={<Icon size="16" />}>
                        <Group justify="space-between" mb="xs">
                            <Text fw={600}>{label}</Text>
                            <Text size="xs" c="dimmed">{formatDateTime(h.timestamp)}</Text>
                        </Group>

                        {/* acted_by: an admin made the change on the person's behalf (X-Act-As). */}
                        <Text size="sm">{h.acted_by
                            ? t('projects.inspect.actorOnBehalf', { actor: h.actor, by: h.acted_by })
                            : t('projects.inspect.actor', { actor: h.actor })}</Text>

                        {h.status_from !== undefined && h.status_to && h.status_from !== h.status_to && (
                            <Group gap="xs" mt="xs">
                                <Badge variant="outline" size="sm">
                                    {h.status_from ? statusLabel(t, h.status_from) : t('projects.inspect.statusNew')}
                                </Badge>
                                <Text size="xs" c="dimmed">→</Text>
                                <Badge variant="outline" size="sm">{statusLabel(t, h.status_to)}</Badge>
                            </Group>
                        )}

                        {(h.parent_from || h.parent_to) && h.parent_from !== h.parent_to && (
                            <Text size="sm" mt="xs">
                                {t('projects.inspect.budgetChange', { from: h.parent_from ?? '—', to: h.parent_to ?? '—' })}
                            </Text>
                        )}

                        {(h.owner_from || h.owner_to) && h.owner_from !== h.owner_to && (
                            <Text size="sm" mt="xs">
                                {t('projects.inspect.ownerChange', { from: h.owner_from ?? '—', to: h.owner_to ?? '—' })}
                            </Text>
                        )}

                        {/* reason_from/reason_to: the budget's purpose was edited; reason below is the note of the entry. */}
                        {h.reason_to !== undefined && h.reason_from !== h.reason_to && (
                            <Text size="sm" mt="xs">
                                {t('projects.inspect.purposeChange', { from: h.reason_from || '—', to: h.reason_to || '—' })}
                            </Text>
                        )}

                        <NodeChangesDiff
                            resources={resources}
                            limitFrom={h.limit_from}
                            limitTo={h.limit_to}
                            dateFrom={h.termination_date_from}
                            dateTo={h.termination_date_to}
                            label={t('projects.inspect.changes')}
                        />

                        {capHistory(t, capCatalog, h.caps_from, h.caps_to).map(c => (
                            <Text key={c.id} size="sm" mt="xs">
                                {t('projects.caps.historyChange', { name: c.label, from: c.from, to: c.to })}
                            </Text>
                        ))}

                        {h.limit_to && !h.limit_from && (
                            <div style={{ marginTop: 8 }}>
                                <Text size="xs" fw={600} c="dimmed" mb="xs">{t('projects.inspect.grantedResources')}</Text>
                                <QuotaBadges resources={resources} quota={h.limit_to} size="xs" />
                            </div>
                        )}

                        {h.reason && (
                            <div style={{ marginTop: 8 }}>
                                <Text size="xs" fw={600} c="dimmed">{t('projects.inspect.reason')}</Text>
                                <Text size="sm">{h.reason}</Text>
                            </div>
                        )}
                    </Timeline.Item>
                );
            })}
        </Timeline>
    );
}

// initialTab decides which tab opens.
export function NodeInspectModal({ opened, onClose, node, resources, initialTab }) {
    const { t } = useTranslation();
    // Opening again — for another node, or via the other trigger — must land on
    // the requested tab, not on whatever was open the last time. The call sites
    // key this modal on (action, node), so a fresh open is a fresh mount and
    // `initialTab` is simply the initial state.
    const [tab, setTab] = useState(initialTab ?? TAB_DETAILS);

    if (!node) return null;
    const budget = isBudget(node);
    const tabs = [
        { value: TAB_DETAILS, label: t('projects.actions.details'), content: <DetailsTab node={node} resources={resources} /> },
        { value: TAB_RESOURCES, label: t('projects.fact.resources'), content: <ResourcesTab node={node} resources={resources} /> },
        {
            value: TAB_ACCESS, label: budget ? t('projects.budgetForm.tabAccess') : t('projects.fact.members'),
            content: <AccessTab node={node} resources={resources} />,
        },
        ...(budget ? [{ value: TAB_AUTO_APPROVE, label: t('projects.budgetForm.tabAutoApprove'), content: <AutoApproveTab node={node} resources={resources} /> }] : []),
        // Sent only to those who look after the node; read-only here.
        ...(budget && hasAttributes(node) ? [{ value: TAB_ATTRIBUTES, label: t('projects.attributes.tab'), content: <AttributesView node={node} /> }] : []),
        ...nodeExtraTabs(t, node, resources, tab),
    ];

    return (
        <Modal opened={opened} onClose={onClose} size={DIALOG_SIZE} styles={DIALOG_STYLES}
            title={t(budget ? 'projects.inspect.titleBudget' : 'projects.inspect.titleProject', { name: nodeTitle(node) })}>
            <Stack>
                {/* The same tab strip as the edit dialogs, so the two forms of
                    the one dialog cannot drift apart. */}
                <FormTabs value={tab} onChange={setTab} tabs={tabs} />

                <DialogFooter>
                    <Button variant="default" onClick={onClose}>{t('projects.actions.close')}</Button>
                </DialogFooter>
            </Stack>
        </Modal>
    );
}
