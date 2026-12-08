import { Alert, Stack, Text } from '@mantine/core';
import { useQueries } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNodesApi } from './api-nodes.jsx';
import { projectKeys } from './query-keys.js';
import { COLOR, exhaustedAbove, isConsumption, resourceName, windowName } from './util-project.jsx';

// ExhaustedAboveHint says under a project's resources that a budget paying for it, or one above it, consumed its limit of a consumption resource the project holds in the current window (exhaustedAbove): the project gets no more of it until the window moves on, whatever it was granted. The API says nothing about this on a project, so the budgets are the ones the viewer may request from and manages (the lists the project pages load anyway, under the same keys); one out of view stays unknown. Nothing for a project without consumption resources, and nothing is asked for one.
export function ExhaustedAboveHint({ node, resources }) {
    const relevant = !!node?.allocations?.length && (resources || []).some(r => isConsumption(r) && (node.limit?.[r.id] ?? 0) !== 0);
    return relevant ? <ExhaustedAboveLines node={node} resources={resources} /> : null;
}

function ExhaustedAboveLines({ node, resources }) {
    const { t } = useTranslation();
    const api = useNodesApi();
    const enabled = !!api?.listEligibleForMe && !!api?.listMyBudgets;
    const [eligible, mine] = useQueries({
        queries: [
            { queryKey: projectKeys.eligibleForMe(), queryFn: () => api.listEligibleForMe(), enabled },
            { queryKey: projectKeys.myBudgets(), queryFn: () => api.listMyBudgets(), enabled },
        ],
    });
    const entries = exhaustedAbove(node, [...(eligible.data?.items ?? []), ...(mine.data?.items ?? [])], resources);
    if (entries.length === 0) return null;
    return (
        <Alert color={COLOR.negative} variant="light" p="xs" mt="xs">
            <Stack gap={2}>
                {entries.map(({ budget, resource }) => (
                    <Text key={`${budget.id}:${resource.id}`} size="xs">
                        {t('projects.resources.budgetExhausted', { budget: budget.name || budget.id, name: resourceName(t, resource), window: windowName(t, resource.window) })}
                    </Text>
                ))}
            </Stack>
        </Alert>
    );
}
