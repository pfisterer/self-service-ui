import { Activity, AlertTriangle, ExternalLink, Eye, Pencil, Play, Rocket, Scale, Trash2, Users, X } from 'lucide-react';
import { Alert, Anchor, Badge, Box, Button, Card, Group, Loader, Stack, Text, Tooltip } from '@mantine/core';
import { AutoCreatedBadge, CopyLinkButton, DeletingBadge, FactRow, MemberSummary, NodeStatusBadge, PersonBadge, PurgeProgress, TokenBadgeList } from './component-common.jsx';
import { COLOR, deletesOnRequest, deletionRequested, expiryTone, expiryValue, getAuthUserEmail, holdsProject, isImported, liveAllocations, managesAllocation, projectDisplayLimit, isProvisioning, isRetired, lastEventAt, openstackProjectUrl, overageEntries, overageText, ownerEmail, projectActions, resourceSummaryText, finalDeletion, labDeletion, openstackSide, catalogKinds, projectKinds, isMemberView } from './util-project.jsx';
import { useAuth } from '/providers/auth.jsx';
import { useTranslation } from 'react-i18next';
import { Link } from 'wouter';
import { useProjectConfig } from './projects.jsx';
import { overleafUrl } from '/features.js';
import { formatDate } from '../format-date.js';
import { ProjectResources } from './component-project-resources.jsx';
import { ExhaustedAboveHint } from './component-exhausted-above.jsx';
import { LlmLimitHints } from './component-llm-limits.jsx';
import { TAB_USAGE } from './modal-inspect.jsx';
import { AllocationList, allocationNode } from './component-allocations.jsx';

// ProjectCard renders one project leaf. It is purely presentational: every
// button reports an action to the owning view via onAction(actionId, node),
// and the view opens the matching dialog. This keeps a single instance of each
// dialog per view instead of one per card.
//
// perspective:
//   'owner'    the viewer owns or administers this project (My Projects)
//   'member'   the viewer only works in it as an authorized user (My Projects): read-only, only its details
//   'manager'  the viewer decides on it (Approvals)
//
// The project consists of allocations, one per paying budget (allocation_leaves); "Paid from" lists them with what the viewer may do with each (AllocationList). managedIds/isRoot: the budgets the viewer manages, so a budget's managers act on their own allocation only. focusId: the allocation the view is about (a waiting request in the inbox, a row of a budget's table).
// How many members a card names before it counts the rest.
const MEMBERS_SHOWN = 5;

//
// link: when set, a button next to the date copies this link to the project.
// jobs: what the project allows of batch jobs ({perPerson, hours}), else null.
// start: where a workspace of the project starts (the start page with it chosen), else null.
// envBuild: the build of the project's workspace environment from Git while it builds or after it failed ({status, message, hasImage}), else null.
export function ProjectCard({ node, resources, perspective = 'owner', onAction, link, envBuild, jobs, start, managedIds = null, isRoot = false, focusId = null }) {
    const { t } = useTranslation();
    const act = (action, tab) => onAction?.(action, node, tab);
    const config = useProjectConfig();

    const imported = isImported(node);
    // Cloud, AI or both — only where the catalogue has both to tell apart.
    const kinds = catalogKinds(resources).length > 1 ? projectKinds(node, resources) : [];
    // Approved but not in OpenStack yet — the reconciler runs on an interval.
    const provisioning = isProvisioning(node, config?.provisioningEnabled, resources, config?.providers);
    const openstackUrl = openstackProjectUrl(config?.openstackDashboardUrl, node);
    const isRejected = node.status === 'rejected';
    const hasHistory = (node.history || []).length > 0;
    const isManager = perspective === 'manager';
    const isMember = perspective === 'member';
    // A member reads the project and works in it; changing, releasing and deleting it stay with its owner and admins (the API refuses them too).
    const can = isMember ? { details: true } : projectActions(node, { manager: isManager, canDelete: deletesOnRequest(config?.retirement) });
    // Given up: when it was put away, and when it goes by itself.
    const archivedAt = node.status === 'archived' ? lastEventAt(node, 'archived') : null;
    // A retired project has one day it goes for good, wherever it lives; an active one only the day its Lab/AI part goes after its end.
    const deletionAt = deletionRequested(node) ? null : finalDeletion(node, resources, config?.retirement);
    const labDeletionAt = deletionRequested(node) || isRetired(node) ? null : labDeletion(node, resources, config?.retirement);

    const createdDate = node.created_at ? formatDate(node.created_at) : '';
    const owner = ownerEmail(node);
    // In My Projects a card is either the viewer's own project or one they
    // administer with its owner — then who that owner is belongs on it too.
    const { user } = useAuth();
    const me = getAuthUserEmail(user).toLowerCase();
    const shared = !isManager && !!owner && owner.toLowerCase() !== me;
    // Always, also on one's own project: every card then reads the same way.
    const showOwner = !!owner;
    const admins = node.admin_scope || [];
    // A few members by name say more than a count: "Owner + 1" read as if the
    // owner were one of two people, whoever the one was.
    const memberTokens = (node.authorized_users || []).map(u => u.token);
    const shownMembers = memberTokens.slice(0, MEMBERS_SHOWN);

    // What the project holds in total (the sum of its paying allocations), or while it waits as a whole what it asks for; which budget pays for what is the "Paid from" row.
    const summaryQuota = projectDisplayLimit(node);
    const resourceSummary = resourceSummaryText(t, resources, summaryQuota);
    // Holders (owner, admins) manage the whole project; a budget's managers their own allocation. In My Projects the card is a holder's unless the viewer is only a member.
    const holder = perspective === 'owner' || (isManager && holdsProject(node, me));
    const allocations = liveAllocations(node);
    // A manager's decision is on an allocation of their budget: the one the view is about, else the first one waiting there.
    const waitingMine = allocations.filter(a => (a.status === 'pending' || a.status === 'change_pending') && managesAllocation(a, managedIds, isRoot));
    const decideOn = isManager ? (waitingMine.find(a => a.id === focusId) ?? waitingMine[0] ?? null) : null;
    // Releasing the whole project is for its holders and whoever manages every budget paying for it.
    const releasable = holder || (allocations.length > 0 && allocations.every(a => managesAllocation(a, managedIds, isRoot)));
    // An LLM project that is still in use: say when its limits keep it from working (no tokens, rates too low).
    const llmHints = projectKinds(node, resources).includes('llm') && !isRetired(node) && !isRejected && !deletionRequested(node);
    // A LaTeX project that runs is worked on in Overleaf (overleafUrl from the UI's configuration, else no link).
    const overleaf = overleafUrl && (node.status === 'approved' || node.status === 'change_pending') && !deletionRequested(node) && projectKinds(node, resources).includes('latex') ? overleafUrl : null;

    // What OpenStack measures where that exceeds the limit above. This is the
    // number the budget is actually charged, so leaving it off turns the
    // Overcommitted badge into a claim the card itself contradicts.
    const overage = overageEntries(resources, node);

    // Rejection reason (if this project was rejected): last matching history entry.
    const rejectionReason = isRejected && hasHistory
        ? [...node.history].reverse().find(h => h.event === 'rejected')?.reason
        : null;

    return (
        <Card withBorder shadow="sm" radius="md" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            <Box style={{ flex: 1 }}>

                {/* ── Header: status + creation date ─────────────────────── */}
                <Group justify="space-between" mb="xs">
                    <Group gap="xs">
                        <NodeStatusBadge status={node.status} provisioning={provisioning} deletionAt={deletionAt} />
                        {kinds.map(k => (
                            <Badge key={k} color={COLOR.identity} variant="light">{t(`projects.kind.${k}`)}</Badge>
                        ))}
                        <AutoCreatedBadge node={node} />
                        {deletionRequested(node) && <DeletingBadge size="sm" purge={openstackSide(node).purge} />}
                        {envBuild && <EnvBuildBadge build={envBuild} />}
                        {jobs && <Badge color={COLOR.identity} variant="outline" tt="none">{t('projects.projectCard.jobs', { count: jobs.perPerson, hours: jobs.hours })}</Badge>}
                        {/* Who shared it says it all, so it stands on the badge rather
                            than behind a hover nobody finds. Not uppercased: an
                            address in capitals is hard to read. */}
                        {shared && (
                            <Tooltip label={t('projects.projectCard.memberTip')} disabled={!isMember} multiline w={280} withArrow>
                                <Badge color={COLOR.identity} variant="outline" tt="none" leftSection={<Users size="11" />}>
                                    {t(isMember ? 'projects.projectCard.memberOf' : 'projects.projectCard.sharedBy', { owner })}
                                </Badge>
                            </Tooltip>
                        )}
                        {openstackSide(node).overcommitted && (
                            <Tooltip label={overage.length > 0
                                ? t('projects.projectCard.overcommittedWithAmount', { amount: overageText(t, overage) })
                                : t('projects.projectCard.overcommitted')}>
                                <Badge color={COLOR.negative} variant="filled" style={{ cursor: 'default' }}>
                                    <AlertTriangle size="11" style={{ marginRight: 3, verticalAlign: 'middle' }} />
                                    {t('projects.projectCard.overcommittedBadge')}
                                </Badge>
                            </Tooltip>
                        )}
                    </Group>
                    <Group gap={4} wrap="nowrap">
                        <Text size="xs" c="dimmed">{createdDate}</Text>
                        {link && <CopyLinkButton link={link} />}
                    </Group>
                </Group>

                {/* Emptying before the deletion takes passes; this is how far it got. */}
                {deletionRequested(node) && <PurgeProgress purge={openstackSide(node).purge} />}

                {/* ── Purpose ────────────────────────────────────────────── */}
                {/* The name opens the project in OpenStack wherever there is
                    one to open (see openstackProjectUrl); otherwise it is text. */}
                <Text fw={700} size="sm" mb="xs">
                    {openstackUrl ? (
                        <Anchor href={openstackUrl} target="_blank" rel="noopener noreferrer" inherit
                            title={t('projects.projectCard.openInOpenStack')}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            {node.name || node.reason} <ExternalLink size="12" />
                        </Anchor>
                    ) : (imported ? (openstackSide(node).external_name || openstackSide(node).external_id || node.id) : (node.name || node.reason))}
                </Text>

                {imported && (
                    <Alert color={COLOR.outside} variant="light" mb="xs" p="xs">
                        {(node.flags || []).includes('promote_on_reconcile')
                            ? t('projects.projectCard.adoptionQueued')
                            : isManager
                                ? t('projects.projectCard.importedManager')
                                : t('projects.projectCard.imported')}
                    </Alert>
                )}

                {/* ── Key facts ──────────────────────────────────────────── */}
                <Stack gap="6" mb="xs">
                    {showOwner && (
                        <FactRow label={t('projects.fact.owner')}>
                            <PersonBadge email={owner} size="xs" />
                        </FactRow>
                    )}

                    {admins.length > 0 && (
                        <FactRow label={t('projects.fact.admins')}>
                            <TokenBadgeList tokens={admins} size="xs" />
                        </FactRow>
                    )}

                    {resourceSummary && (
                        <FactRow label={t('projects.fact.resources')}>
                            <ProjectResources node={node} resources={resources}
                                quota={summaryQuota} size="sm" />
                            <ExhaustedAboveHint node={node} resources={resources} />
                        </FactRow>
                    )}

                    {/* Which budget pays for what, until when, what waits, and one the project goes on without. */}
                    {allocations.length > 0 ? (
                        <FactRow label={t('projects.fact.paidFrom')}>
                            <AllocationList project={node} resources={resources} holder={holder}
                                managedIds={managedIds} isRoot={isRoot} focusId={focusId}
                                onAction={isMember ? undefined : onAction} />
                        </FactRow>
                    ) : (node.allocations || []).length > 0 && (
                        // Given up or refused: who paid, every budget of it — a project has no single budget.
                        <FactRow label={t('projects.fact.paidFrom')}>
                            <AllocationList project={node} resources={resources} all />
                        </FactRow>
                    )}

                    {/* Only the resources that exceed their limit, so the row
                        stays short and every figure on it is the reason the
                        badge is there. */}
                    {overage.length > 0 && (
                        <FactRow label={t('projects.fact.inUse')} hint={t('projects.projectCard.inUseHint')}>
                            <Text size="xs" c={COLOR.negative} fw={600}>{overageText(t, overage)}</Text>
                        </FactRow>
                    )}

                    {/* Only a date that is close keeps a colour, because then it
                        IS the message; anything further out reads like the rows
                        above it. */}
                    {node.termination_date && !isRetired(node) && (
                        <FactRow label={t('projects.fact.validUntil')}>
                            <Text size="xs" c={expiryTone(node.termination_date) === 'gray'
                                ? undefined
                                : `${expiryTone(node.termination_date)}.7`}>
                                {expiryValue(t, node.termination_date)}
                            </Text>
                        </FactRow>
                    )}

                    {archivedAt && (
                        <FactRow label={t('projects.fact.archivedOn')}>{formatDate(archivedAt)}</FactRow>
                    )}
                    {deletionAt && (
                        <FactRow label={t('projects.fact.deletion')}>{formatDate(deletionAt)}</FactRow>
                    )}
                    {/* The Lab/AI part goes by itself after the end: from then on the date is the message. */}
                    {labDeletionAt && (
                        <FactRow label={t('projects.fact.labDeletion')} hint={t('projects.fact.labDeletionHint')}>
                            <Text size="xs" c={expiryTone(labDeletionAt) === 'gray' ? undefined : `${expiryTone(labDeletionAt)}.7`}>
                                {formatDate(labDeletionAt)}
                            </Text>
                        </FactRow>
                    )}

                    {/* A member sees no member list, only how many others there are (the API leaves them out). */}
                    {isMemberView(node) && (
                        <FactRow label={t('projects.fact.members')}><MemberSummary node={node} /></FactRow>
                    )}
                    {!isMemberView(node) && memberTokens.length > 0 && (
                        <FactRow label={t('projects.fact.members')}>
                            <Group gap="xs" wrap="wrap">
                                <TokenBadgeList tokens={shownMembers} size="xs" />
                                {memberTokens.length > shownMembers.length && (
                                    <Text size="xs" c="dimmed">
                                        {t('projects.projectCard.membersMore', { count: memberTokens.length - shownMembers.length })}
                                    </Text>
                                )}
                            </Group>
                        </FactRow>
                    )}
                </Stack>

                {llmHints && (
                    <Box mb="xs">
                        <LlmLimitHints compact resources={resources} limit={summaryQuota} />
                    </Box>
                )}

                {rejectionReason && (
                    <Card.Section withBorder inheritPadding py="xs" mt="xs">
                        <Group gap="xs">
                            <X size="14" />
                            <Text size="xs">{rejectionReason}</Text>
                        </Group>
                    </Card.Section>
                )}
            </Box>

            {/* ── Actions ────────────────────────────────────────────────── */}
            <Card.Section withBorder inheritPadding py="xs" mt="auto">
                <Group grow>
                    {/* One dialog per project, with history and usage as tabs:
                        editable where it may be changed, read-only otherwise.
                        Editing is not an owner privilege: a manager of the
                        funding chain may change a project too, and on a request
                        that is still pending their edit amends it in place —
                        which is how you trim an over-sized request instead of
                        rejecting it. On an approved project the same edit
                        becomes a proposal they then approve. */}
                    {can.change ? (
                        <Button variant="light" size="xs" onClick={() => act('change')}>
                            <Pencil size="13" style={{ marginRight: 4 }} />{t('projects.actions.edit')}
                        </Button>
                    ) : (
                        <Button variant="light" size="xs" onClick={() => act('details')}>
                            <Eye size="13" style={{ marginRight: 4 }} />{t('projects.actions.details')}
                        </Button>
                    )}
                    {/* What it consumed day by day: the same dialog, on its consumption tab. Only a cloud project has that history; for the others the tab repeats the bars above. */}
                    {openstackSide(node).external_id && (
                        <Button variant="light" size="xs" onClick={() => act(can.change ? 'change' : 'details', TAB_USAGE)}>
                            <Activity size="13" style={{ marginRight: 4 }} />{t('projects.consumption.tab')}
                        </Button>
                    )}
                    {/* Also a manager's to do: they carry the budget it is paid
                        from, and the API has always allowed a manager of the
                        funding chain to release a leaf. Without the button they
                        had to ask the owner to hand back resources. */}
                    {can.release && releasable && (
                        <Button color={COLOR.negative} variant="light" size="xs" onClick={() => act('release')}>
                            {t('projects.actions.release')}
                        </Button>
                    )}
                    {can.deleteForGood && (
                        <Button color={COLOR.negative} variant="light" size="xs" onClick={() => act('delete-for-good')}>
                            <Trash2 size="13" style={{ marginRight: 4 }} />{t('projects.actions.deleteForGood')}
                        </Button>
                    )}

                    {/* Manager actions: a decision on the allocation of their budget that waits. */}
                    {decideOn && (
                        <Button color={COLOR.attention} variant="light" size="xs" onClick={() => onAction?.('decide', allocationNode(decideOn, node))}>
                            <Scale size="13" style={{ marginRight: 4 }} />{t('projects.actions.decide')}
                        </Button>
                    )}
                    {/* An import has no allocation yet: decided as the project it is. */}
                    {!decideOn && allocations.length === 0 && can.decide && (
                        <Button color={COLOR.attention} variant="light" size="xs" onClick={() => act('decide')}>
                            <Scale size="13" style={{ marginRight: 4 }} />{t('projects.actions.decide')}
                        </Button>
                    )}
                    {can.adopt && (
                        <Button color={COLOR.outside} variant="light" size="xs" onClick={() => act('adopt')}>
                            <Rocket size="13" style={{ marginRight: 4 }} />{t('projects.actions.adopt')}
                        </Button>
                    )}
                </Group>
                {/* The main action on a line of its own below, the whole width: beside three others its label was cut off. */}
                {start && (
                    <Button fullWidth mt="xs" variant="filled" size="xs" component={Link} href={start}>
                        <Play size="13" style={{ marginRight: 4 }} />{t('projects.actions.startWorkspace')}
                    </Button>
                )}
                {overleaf && (
                    <Button fullWidth mt="xs" variant="filled" size="xs" component="a" href={overleaf} target="_blank" rel="noopener noreferrer">
                        <ExternalLink size="13" style={{ marginRight: 4 }} />{t('projects.actions.openOverleaf')}
                    </Button>
                )}
            </Card.Section>
        </Card>
    );
}

// EnvBuildBadge says that the project's environment is being built (servers wait for it, or start with the previous one) or that its build failed, with the reason on hover.
function EnvBuildBadge({ build }) {
    const { t } = useTranslation();
    if (build.status === 'failed') {
        return (
            <Tooltip label={t('projects.projectCard.envFailedTip', { message: build.message })} multiline w={320} withArrow>
                <Badge color="red" variant="light" leftSection={<AlertTriangle size="11" />}>{t('projects.projectCard.envFailed')}</Badge>
            </Tooltip>
        );
    }
    const key = build.hasImage ? 'envRebuilding' : 'envBuilding';
    return (
        <Tooltip label={t(`projects.projectCard.${key}Tip`)} multiline w={320} withArrow>
            <Badge color="blue" variant="light" leftSection={<Loader size={10} color="blue" />}>{t(`projects.projectCard.${key}`)}</Badge>
        </Tooltip>
    );
}
