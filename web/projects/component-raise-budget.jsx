import { useQueries, useQuery } from '@tanstack/react-query';
import { Alert, Button, Stack, Text } from '@mantine/core';
import { ArrowUpCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNodesApi } from './api-nodes.jsx';
import { projectKeys } from './query-keys.js';
import { COLOR, idsAbove, nodeTitle, resourceSummaryText } from './util-project.jsx';

// useBudgetChain loads a budget fresh with the budgets above it, as far as the viewer may read them (a 403 leaves the rest unknown): what raisePlan needs to say which of them would have to grow. known: the budget as a list has it, used until the fresh copy is there. Nothing is loaded while enabled is false; the chain is then the known budget alone.
// Returns { budget, chain, chainComplete }: chain from the budget upward, nearest first; chainComplete whether it reaches the top.
export function useBudgetChain(budgetId, known, enabled) {
    const api = useNodesApi();
    const on = enabled && !!api && !!budgetId;
    const budgetQuery = useQuery({
        queryKey: projectKeys.node(budgetId),
        queryFn: () => api.getNode(budgetId),
        enabled: on,
        retry: false,
    });
    const budget = (budgetQuery.data?.kind === 'budget' ? budgetQuery.data : null) ?? known ?? null;
    const aboveIds = budget ? idsAbove(budget) : [];
    const aboveQueries = useQueries({
        queries: aboveIds.map(id => ({ queryKey: projectKeys.node(id), queryFn: () => api.getNode(id), enabled: on, retry: false })),
    });
    // The top budget is in no path: it is what the top-most one there hangs under.
    const topAbove = aboveQueries[aboveQueries.length - 1]?.data;
    const rootId = topAbove?.parent_id && !aboveIds.includes(topAbove.parent_id) ? topAbove.parent_id : null;
    const rootQuery = useQuery({
        queryKey: projectKeys.node(rootId),
        queryFn: () => api.getNode(rootId),
        enabled: on && !!rootId,
        retry: false,
    });
    const chain = [];
    let chainComplete = false;
    if (budget) {
        chain.push(budget);
        chainComplete = !budget.parent_id;
        for (const q of [...aboveQueries, ...(rootId ? [rootQuery] : [])]) {
            if (chainComplete || !q.data) break;
            chain.push(q.data);
            chainComplete = !q.data.parent_id;
        }
    }
    return { budget, chain, chainComplete };
}

// RaiseBudgetOffer says which budget lacks room for a project (raisePlan's top-most step) and, where the viewer may raise it, offers to: in full, or as the button alone beside a note (compact). Every other limit stays text — whose the budget is to raise, a request on it to decide first, a budget above out of view.
export function RaiseBudgetOffer({ plan, resources, chainComplete, onRaise, compact = false }) {
    const { t } = useTranslation();
    const top = plan?.[0];
    if (!top) return null;
    const amount = (q) => resourceSummaryText(t, resources, q);
    const name = nodeTitle(top.budget);
    const button = top.raisable && (
        <Button size={compact ? 'compact-sm' : 'xs'} variant="light" leftSection={<ArrowUpCircle size="14" />} onClick={() => onRaise(top)}>
            {t('projects.projectForm.raise.button', { name, amount: amount(top.short) })}
        </Button>
    );
    if (compact) return button || null;
    const lines = [];
    if (top.raisable) {
        lines.push(t('projects.projectForm.raise.missing', { name, amount: amount(top.short) }));
    } else {
        lines.push(top.ownShort || !top.child
            ? t('projects.projectForm.raise.parentFree', { name, amount: amount(top.short) })
            : t('projects.projectForm.raise.parentLimit', { name: nodeTitle(top.child), parent: name, amount: amount(top.short) }));
        if (top.reason === 'pending') lines.push(t('projects.projectForm.raise.pending', { name }));
        else if (top.reason === 'inherits') lines.push(t('projects.projectForm.raise.inherits', { name, parent: top.budget.parent_name || '…' }));
        else if (top.budget.parent_name) lines.push(t('projects.projectForm.raise.notManager', { parent: top.budget.parent_name }));
    }
    if (!chainComplete) lines.push(t('projects.projectForm.raise.aboveUnknown'));
    return (
        <Alert color={top.raisable ? COLOR.info : COLOR.attention} variant="light" p="xs" icon={<ArrowUpCircle size="16" />}>
            <Stack gap={6} align="flex-start">
                {lines.map(l => <Text key={l} size="xs">{l}</Text>)}
                {button}
            </Stack>
        </Alert>
    );
}
