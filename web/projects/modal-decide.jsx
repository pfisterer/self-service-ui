import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Anchor, Checkbox, Loader, Stack, Text } from '@mantine/core';
import { Trans, useTranslation } from 'react-i18next';
import { useForm } from '@mantine/form';
import { useNodesApi } from './api-nodes.jsx';
import { projectKeys } from './query-keys.js';
import { FormModal } from './component-form-modal.jsx';
import { NodeChangesDiff, NodeUsageBars, QuotaBadges } from './component-common.jsx';
import { QuotaInputs, validateQuota } from './component-quota-inputs.jsx';
import { ReasonField, reasonError } from './component-reason-field.jsx';
import { useNodeMutation } from './use-node-mutation.jsx';
import { formatError } from '/helper/api-error.js';
import { budgetShortfall, canRaise, COLOR, isAllocation, isBudget, isCoFunded, nodeTitle, ownerEmail, projectNeed, raisePlan, resourceSummaryText } from './util-project.jsx';
import { budgetPathText } from './component-budget-path.jsx';
import { BudgetFormModal } from './modal-budget-form.jsx';
import { RaiseBudgetOffer, useBudgetChain } from './component-raise-budget.jsx';

// RequestedBy names who asked: the owner of a project, whoever filed a budget
// request — a budget has no owner.
export function RequestedBy({ node }) {
    const { t } = useTranslation();
    const who = ownerEmail(node) || node.created_by;
    if (!who) return null;
    return (
        <Text size="sm">
            <b>{t('projects.approve.requestedByLabel')}</b>{' '}
            <Anchor href={`mailto:${who}`} size="sm">{who}</Anchor>
        </Text>
    );
}

// DecisionModal is where a manager decides on a request or a proposed change:
// what was asked, by whom and what for, what it does to the budget — and then
// approve it (as asked or with another amount) or reject it with a reason. One
// dialog for both answers, so either is given knowing the same facts.
//
// myBudgets, isRoot: what the viewer manages. Where the paying budget (or one above it) lacks room for what would be granted, someone who may raise it (a manager of a budget above it) gets the budget's dialog on top of this one, prefilled with the amount missing, as in the project dialog; onBudgetChanged runs after it saved, and this dialog keeps the reason and amounts entered and looks again.
export function DecisionModal({ opened, onClose, onDone, onBudgetChanged, resources, node, myBudgets = [], isRoot = false }) {
    const { t } = useTranslation();
    const api = useNodesApi();
    const isChange = node?.status === 'change_pending';
    // The proposed limit for a change, the requested one for something new.
    const requested = isChange ? (node?.pending?.limit || node?.limit) : node?.limit;
    const [reasonCheck, setReasonCheck] = useState(false);
    // The budget being raised from here ({ budget, parent, add }), or null.
    const [raise, setRaise] = useState(null);

    const form = useForm({
        initialValues: { adjust: false, quota: { ...requested }, reason: '' },
        validate: (values) => (values.adjust
            ? Object.fromEntries(
                Object.entries(validateQuota(t, resources, values.quota, { providerDefaults: true })).map(([id, msg]) => [`quota.${id}`, msg]))
            : {}),
    });

    // The funding budget, for the impact preview; without it the preview is
    // simply left out.
    const parentQuery = useQuery({
        queryKey: projectKeys.node(node?.parent_id),
        queryFn: () => api.getNode(node.parent_id),
        enabled: !!api && !!node?.parent_id && opened,
        retry: false,
    });
    const parent = parentQuery.data;

    // What this approval adds to the budget: for a change only the increase.
    const { adjust, quota, reason } = form.values;
    const incoming = useMemo(() => {
        if (!node) return null;
        const granted = adjust ? quota : requested;
        if (!isChange) return granted;
        return Object.fromEntries((resources || []).map(r => [
            r.id, Math.max(0, (granted?.[r.id] ?? 0) - (node.limit?.[r.id] ?? 0)),
        ]));
    }, [node, isChange, adjust, quota, requested, resources]);

    // What the grant needs the budgets to have free (for a change only its growth, a rate its whole new value), and — while the paying budget lacks it — that budget with the ones above it, to say which would have to grow. A budget's own request is bounded by the limit above it, not by free room: no offer there.
    const managedIds = useMemo(() => new Set((myBudgets || []).map(b => b.id)), [myBudgets]);
    const need = node && !isBudget(node) ? projectNeed({ isChange: true, node, quota: adjust ? quota : requested, resources }) : {};
    const lacking = !!parent && Object.keys(budgetShortfall(parent, need, resources)).length > 0;
    const { chain, chainComplete } = useBudgetChain(node?.parent_id, parent?.kind === 'budget' ? parent : null, opened && lacking);
    const plan = lacking ? raisePlan(chain, need, resources, { canRaise: (b) => canRaise(b, managedIds, isRoot) }) : [];

    const approve = useNodeMutation({
        onDone,
        onClose,
        mutationFn: (values) => {
            // A modified limit only where it differs from what was asked.
            const changed = values.adjust
                && (resources || []).some(r => (values.quota[r.id] ?? 0) !== (requested?.[r.id] ?? 0));
            return api.approve(node.id, node.revision, changed ? values.quota : null);
        },
    });
    const reject = useNodeMutation({
        onDone,
        onClose,
        mutationFn: () => api.reject(node.id, reason.trim()),
    });

    if (!node) return null;

    const reasonProblem = reasonError(reason, t('projects.reject.reasonRequired'));
    const doReject = () => {
        setReasonCheck(true);
        if (!reasonProblem) reject.mutate();
    };
    const failed = approve.error || reject.error;

    // The budget's dialog for a raise is a sibling, not a child: a child's submit would bubble through the React tree into this form and approve too.
    return (
        <>
        <FormModal
            opened={opened}
            onClose={onClose}
            // Escape belongs to the budget's dialog while it is open over this one.
            closeOnEscape={!raise}
            size="lg"
            title={t(isChange ? 'projects.decide.titleChange' : 'projects.decide.title', { name: nodeTitle(node) })}
            onSubmit={form.onSubmit(values => approve.mutate(values))}
            submitting={approve.isPending}
            submitDisabled={reject.isPending}
            submitError={failed && formatError(failed)}
            submitLabel={t('projects.actions.approve')}
            submitColor={COLOR.positive}
            secondary={{
                label: t('projects.actions.reject'),
                color: COLOR.negative,
                onClick: doReject,
                loading: reject.isPending,
                disabled: approve.isPending,
            }}
        >
            <Stack gap="4">
                <RequestedBy node={node} />
                {node.reason && <Text size="sm"><b>{t('projects.approve.purposeLabel')}</b> {node.reason}</Text>}
                {isBudget(node) && (
                    <Alert color={COLOR.info} variant="light" p="xs">
                        <Trans i18nKey="projects.approve.budgetNote" components={{ 1: <b /> }} />
                    </Alert>
                )}
                {/* An allocation is what one budget pays for a project: the decision is about this budget's part only. */}
                {isAllocation(node) && (
                    <Alert color={COLOR.info} variant="light" p="xs">
                        <Text size="xs">
                            {t('projects.allocation.decideNote', { budget: budgetPathText(node.parent_path, node.parent_name || node.parent_id) })}
                            {isCoFunded(node.project) && ` ${t('projects.allocation.decideCoFunded', { total: resourceSummaryText(t, resources, node.project.limit) || '—' })}`}
                            {/* Waiting for everything is all or nothing: refusing this part refuses the whole request. */}
                            {node.status === 'pending' && node.project?.status === 'pending' && node.project?.start_when === 'all' && ` ${t('projects.allocation.decideAllOrNothing')}`}
                        </Text>
                    </Alert>
                )}
            </Stack>

            {/* A change shows before and after; something new what it asks for. */}
            {isChange ? (
                <>
                    <NodeChangesDiff
                        resources={resources}
                        limitFrom={node.limit}
                        limitTo={node.pending?.limit}
                        dateFrom={node.termination_date}
                        dateTo={node.pending?.termination_date}
                        usersFrom={node.authorized_users}
                        usersTo={node.pending?.authorized_users}
                        label={t('projects.changes.proposed')}
                    />
                    <Text size="xs" c="dimmed">{t('projects.reject.changeNote')}</Text>
                </>
            ) : (
                <div>
                    <Text size="sm" fw={600} mb="xs">{t('projects.approve.requestedAmount')}</Text>
                    <QuotaBadges resources={resources} quota={requested} hideZero />
                </div>
            )}

            <Checkbox
                label={t('projects.approve.adjust')}
                description={t('projects.approve.adjustHint')}
                {...form.getInputProps('adjust', { type: 'checkbox' })}
            />
            {adjust && (
                <QuotaInputs
                    providerDefaults
                    resources={resources}
                    value={quota}
                    errors={Object.fromEntries((resources || []).map(r => [r.id, form.errors[`quota.${r.id}`]]))}
                    onChange={(id, v) => {
                        form.setFieldValue(`quota.${id}`, v);
                        form.clearFieldError(`quota.${id}`);
                    }}
                />
            )}

            {parentQuery.isPending
                ? <Loader size="xs" />
                : parent && (
                    <div>
                        <Text size="sm" fw={600} mb="xs">
                            {t('projects.approve.impact', { name: parent.name || parent.id })}
                        </Text>
                        <NodeUsageBars resources={resources} node={parent} incomingQuota={incoming} />
                    </div>
                )}
            <RaiseBudgetOffer plan={plan} resources={resources} chainComplete={chainComplete}
                onRaise={(step) => setRaise({ budget: step.budget, parent: step.parent, add: step.short })} />

            <ReasonField
                data-autofocus
                label={t('projects.decide.reason')}
                description={t('projects.decide.reasonHint')}
                placeholder={t('projects.reject.reasonPlaceholder')}
                value={reason}
                error={reasonCheck ? reasonProblem : null}
                onChange={(e) => form.setFieldValue('reason', e.currentTarget.value)}
            />
        </FormModal>
        {raise && (
            <BudgetFormModal
                key={`raise:${raise.budget.id}`}
                opened
                mode="edit"
                node={raise.budget}
                parent={raise.parent}
                resources={resources}
                raiseBy={raise.add}
                raiseFor={nodeTitle(node)}
                zIndex={300}
                onClose={() => setRaise(null)}
                onDone={() => onBudgetChanged?.()}
            />
        )}
        </>
    );
}
