import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import { useTranslation } from 'react-i18next';
import { Zap } from 'lucide-react';
import { Alert, Button, Checkbox, Group, Modal, Stack, Text, TextInput } from '@mantine/core';
import { llmKeys } from '/llm/query-keys.js';
import { useNodesApi } from './api-nodes.jsx';
import { projectKeys } from './query-keys.js';
import { followMaxBudgets, isConsumption, resourceSummaryText } from './util-project.jsx';
import { quickStartAllocations, quickStartWant } from './util-offers.js';
import { AREA_PROJECTS } from './start-link.js';

// QuickStartButton ("Schnellstart") creates, after one confirmation, a project of the area with everything the budgets grant the viewer at once (quickStartWant), split over them by the server (planSplit) and created from what is granted at once only, so it starts right away and nothing waits for a manager. The same for every area; the project then opens in the area's list. Hidden where no budget grants anything at once.
//
// deleting: one of the viewer's projects of the area is being deleted. The server counts what it holds against the person's share until it is gone (accounting chargeReleased, about one pass of the reconciler after "Sofort endgültig löschen"), while the headroom here no longer does: the dialog says so beforehand, and a refusal meanwhile is explained by it.
export function QuickStartButton({ area, budgets, scope, myProjects, deleting = false }) {
    const { t } = useTranslation();
    const api = useNodesApi();
    const queryClient = useQueryClient();
    const [, navigate] = useLocation();
    const [opened, setOpened] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [name, setName] = useState('');
    const want = quickStartWant(budgets, scope, myProjects);
    // The hook "always the maximum": offered, and ticked by default, where the project gets consumption resources (LLM tokens) and a budget with a limit per person gives them; it then follows those budgets (new ones, ones gone, changed limits).
    const feeding = followMaxBudgets(budgets, scope);
    const followable = feeding.length > 0 && (scope || []).some(r => isConsumption(r) && (want[r.id] ?? 0) > 0);
    const [followMax, setFollowMax] = useState(true);
    if (Object.keys(want).length === 0) return null;
    const areaName = t(`projects.kind.${area}`);
    // The name is optional: left empty, the project is called after the area ("Cloud-Quickstart").
    const defaultName = t('projects.quickStart.name', { area: areaName });

    async function start() {
        setBusy(true);
        setError(null);
        try {
            const plan = await api.planSplit({ limit: want, budgetIds: budgets.map(b => b.id) });
            const allocations = quickStartAllocations(plan);
            if (allocations.length === 0) throw new Error(t(deleting ? 'projects.quickStart.nothingWhileDeleting' : 'projects.quickStart.nothing'));
            const project = await api.createNode({
                kind: 'project',
                name: name.trim() || defaultName,
                reason: t('projects.quickStart.reason'),
                start_when: 'now',
                allocations,
                ...(followable ? { follow_auto_approve_max: followMax } : {}),
            });
            // The LLM and Workspaces menus appear once the viewer is a member of a project of the area (useAiAreasVisible): ask the AI service again.
            await Promise.all([projectKeys.mine(), llmKeys.me()].map(queryKey => queryClient.invalidateQueries({ queryKey })));
            setOpened(false);
            navigate(`~${AREA_PROJECTS[area]}${project?.id ? `?project=${encodeURIComponent(project.id)}` : ''}`);
        } catch (e) {
            setError(e?.message || String(e));
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            <Button leftSection={<Zap size={16} />} onClick={() => { setError(null); setName(''); setFollowMax(true); setOpened(true); }}>{t('projects.quickStart.button')}</Button>
            <Modal opened={opened} onClose={() => setOpened(false)} title={t('projects.quickStart.title', { area: areaName })}>
                <Stack gap="sm">
                    <Text size="sm">{t('projects.quickStart.intro')}</Text>
                    <Text size="sm" fw={600}>{resourceSummaryText(t, scope, want)}</Text>
                    <TextInput
                        label={t('projects.quickStart.nameLabel')}
                        description={t('projects.quickStart.nameHint', { name: defaultName })}
                        placeholder={defaultName}
                        value={name}
                        onChange={e => setName(e.currentTarget.value)}
                        onKeyDown={e => { if (e.key === 'Enter' && !busy) start(); }}
                        data-autofocus
                    />
                    {followable && (
                        <Checkbox
                            label={t('projects.followMax.label')}
                            description={t('projects.followMax.hintQuickStart', { budgets: feeding.map(b => b.name || b.id).join(', ') })}
                            checked={followMax}
                            onChange={(e) => setFollowMax(e.currentTarget.checked)}
                        />
                    )}
                    <Text size="xs" c="dimmed">{t('projects.quickStart.hint')}</Text>
                    {deleting && !error && <Alert color="blue" variant="light">{t('projects.quickStart.deleting')}</Alert>}
                    {error && <Alert color="red" variant="light">{error}</Alert>}
                    <Group justify="flex-end">
                        <Button variant="default" onClick={() => setOpened(false)}>{t('projects.quickStart.cancel')}</Button>
                        <Button loading={busy} onClick={start}>{t('projects.quickStart.create')}</Button>
                    </Group>
                </Stack>
            </Modal>
        </>
    );
}
