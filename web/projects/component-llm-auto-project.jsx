import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'wouter';
import { Alert, Anchor, Button, Group, Loader, Modal, Stack, Text } from '@mantine/core';
import { formatError } from '/helper/api-error.js';
import { llmKeys } from '/llm/query-keys.js';
import { useNodesApi } from './api-nodes.jsx';
import { projectKeys } from './query-keys.js';
import { startLink } from './start-link.js';

// projectHref is the address of a project for links from anywhere (ProjectLink finds where the viewer sees it); `~` makes it absolute inside a nested router.
const projectHref = (project) => `~/projects?project=${encodeURIComponent(project.id)}`;

// useLlmAutoProject is the state of the personal LLM project (GET /v1/areas/llm/auto-project: { declined, offer, project? }) and the two actions on it: create (POST, after undoing the mark first where the viewer declined it, so one click does both) and reset (only undo the mark). Both refresh the project lists (tree(), which holds the state as well) and the AI service's view of the viewer, whose LLM menu appears with the first project of the area. `answer` is what the last create got back ({ status, project? }); dismiss clears answer and error (for a page that shows them above its list).
export function useLlmAutoProject({ enabled = true } = {}) {
    const api = useNodesApi();
    const queryClient = useQueryClient();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [answer, setAnswer] = useState(null);
    const [resetDone, setResetDone] = useState(false);
    const query = useQuery({
        queryKey: projectKeys.llmAutoProject(),
        queryFn: () => api.getLlmAutoProject(),
        enabled: enabled && !!api?.getLlmAutoProject,
        retry: false,
    });

    async function run(action) {
        setBusy(true);
        setError(null);
        try {
            await action();
            await Promise.all([projectKeys.tree(), llmKeys.me()].map(queryKey => queryClient.invalidateQueries({ queryKey })));
        } catch (e) {
            setError(formatError(e));
        } finally {
            setBusy(false);
        }
    }

    const create = () => run(async () => {
        if (query.data?.declined) await api.resetLlmDeclined();
        setAnswer(await api.createLlmAutoProject());
    });
    const reset = () => run(async () => {
        await api.resetLlmDeclined();
        setResetDone(true);
    });
    const dismiss = () => { setAnswer(null); setError(null); };
    return { query, state: query.data, busy, error, answer, resetDone, create, reset, dismiss };
}

// CreateAnswer says what a create got back: created or there already (with a link to the project), declined (somebody else's click in between), no offer; with onDismiss the alert has a close button.
export function CreateAnswer({ answer, onOpen, onDismiss }) {
    const { t } = useTranslation();
    const { status, project } = answer;
    const close = onDismiss ? { withCloseButton: true, onClose: onDismiss, closeButtonLabel: t('projects.llmAutoProject.close') } : {};
    if ((status === 'created' || status === 'exists') && project) {
        return (
            <Alert color="green" variant="light" p="sm" {...close}>
                <Stack gap={4} align="flex-start">
                    <Text size="sm">{t(status === 'created' ? 'projects.llmAutoProject.created' : 'projects.llmAutoProject.exists', { name: project.name || project.id })}</Text>
                    <Anchor component={Link} href={projectHref(project)} size="sm" onClick={onOpen}>{t('projects.llmAutoProject.open')}</Anchor>
                </Stack>
            </Alert>
        );
    }
    if (status === 'declined') return <Alert color="yellow" variant="light" p="sm" {...close}><Text size="sm">{t('projects.llmAutoProject.declinedText')}</Text></Alert>;
    return <NoOffer onDismiss={onDismiss} />;
}

// NoOffer explains why nothing can be created at once and where a project for the language models comes from instead.
function NoOffer({ onOpen, onDismiss }) {
    const { t } = useTranslation();
    return (
        <Alert color="yellow" variant="light" p="sm" {...(onDismiss ? { withCloseButton: true, onClose: onDismiss, closeButtonLabel: t('projects.llmAutoProject.close') } : {})}>
            <Stack gap={4} align="flex-start">
                <Text size="sm">{t('projects.llmAutoProject.noOffer')}</Text>
                <Anchor component={Link} href={`~${startLink('llm', '')}`} size="sm" onClick={onOpen}>{t('projects.llmAutoProject.toStart')}</Anchor>
            </Stack>
        </Alert>
    );
}

// LlmAutoProjectNotice is the area LLM's line about the personal LLM project, under Sprachmodelle: while there is none and budgets give tokens at once (offer), the button that creates it — the chat cannot create it by itself for lack of the person's token; where the viewer declined it (deleted the one the service had created), the same button undoes that first. Declined without an offer: only the switch that undoes it, so the next request of the LLM service creates it again. `auto` is the hook result of a page that owns it (so the answer outlives the notice, which goes away with the first project); without it the notice uses its own. Shown by the page only while the viewer has no project in the area (with projects its button offers the create). Nothing where a project exists, nothing is offered and nothing was declined, or the API is not there (an older server, a deployment without it).
export function LlmAutoProjectNotice({ auto = null }) {
    const { t } = useTranslation();
    const own = useLlmAutoProject({ enabled: !auto });
    const { state, busy, error, answer, resetDone, create, reset } = auto ?? own;

    if (answer) return <CreateAnswer answer={answer} />;
    if (resetDone) {
        return <Alert color="green" variant="light" p="sm"><Text size="sm">{t('projects.llmAutoProject.resetDone')}</Text></Alert>;
    }
    if (!state || state.project) return null;
    if (state.offer) {
        return (
            <Alert color="blue" variant="light" p="sm" title={t(state.declined ? 'projects.llmAutoProject.declinedTitle' : 'projects.llmAutoProject.title')}>
                <Stack gap="xs" align="flex-start">
                    <Text size="sm">{t(state.declined ? 'projects.llmAutoProject.declinedOfferText' : 'projects.llmAutoProject.offerText')}</Text>
                    <Button size="xs" variant="filled" loading={busy} onClick={create}>{t(state.declined ? 'projects.llmAutoProject.resetAndCreate' : 'projects.llmAutoProject.create')}</Button>
                    {error && <Text size="xs" c="red.8">{error}</Text>}
                </Stack>
            </Alert>
        );
    }
    if (!state.declined) return null;
    return (
        <Alert color="blue" variant="light" p="sm" title={t('projects.llmAutoProject.declinedTitle')}>
            <Stack gap="xs" align="flex-start">
                <Text size="sm">{t('projects.llmAutoProject.declinedText')}</Text>
                <Button size="xs" variant="light" loading={busy} onClick={reset}>{t('projects.llmAutoProject.reset')}</Button>
                {error && <Text size="xs" c="red.8">{error}</Text>}
            </Stack>
        </Alert>
    );
}

// LlmAutoProjectAction is the action of the LLM card in "Meine Ressourcen", one button: while there is no personal LLM project and budgets give tokens at once (offer), "Persönliches LLM-Projekt anlegen" — where the viewer declined it, "Wieder einschalten und persönliches LLM-Projekt anlegen", which undoes that first; otherwise `fallback` (the button for a new project). After a create, what it got back. The case declined without an offer is left to the notice under Sprachmodelle (LlmAutoProjectNotice).
export function LlmAutoProjectAction({ fallback = null }) {
    const { t } = useTranslation();
    const { state, busy, error, answer, create } = useLlmAutoProject();

    if (answer) return <CreateAnswer answer={answer} />;
    if (!state || state.project || !state.offer) return fallback;
    return (
        <Stack gap={4} align="flex-start">
            <Button variant="default" loading={busy} onClick={create}>{t(state.declined ? 'projects.llmAutoProject.resetAndCreate' : 'projects.llmAutoProject.create')}</Button>
            {error && <Text size="xs" c="red.8">{error}</Text>}
        </Stack>
    );
}

// LlmAutoProjectDialog is what a link with ?llm-auto-project=1 opens on any page (the chat links there, as it cannot create the project itself): the case at hand — create it; declined, so switch it on again and create it; there already, with a link to it; nothing given at once, with the way to a project by quick start or request.
export function LlmAutoProjectDialog({ onClose }) {
    const { t } = useTranslation();
    const { query, state, busy, error, answer, create } = useLlmAutoProject();

    let body;
    if (answer) {
        body = <CreateAnswer answer={answer} onOpen={onClose} />;
    } else if (query.isPending && query.fetchStatus !== 'idle') {
        body = <Group justify="center" py="md"><Loader size="sm" /></Group>;
    } else if (query.isError || !state) {
        body = <Alert color="red" variant="light" p="sm"><Text size="sm">{query.error ? formatError(query.error) : t('projects.llmAutoProject.unavailable')}</Text></Alert>;
    } else if (state.project) {
        body = <CreateAnswer answer={{ status: 'exists', project: state.project }} onOpen={onClose} />;
    } else if (state.offer) {
        body = (
            <Stack gap="sm" align="flex-start">
                <Text size="sm">{t(state.declined ? 'projects.llmAutoProject.declinedOfferText' : 'projects.llmAutoProject.dialogIntro')}</Text>
                <Button loading={busy} onClick={create} data-autofocus>{t(state.declined ? 'projects.llmAutoProject.resetAndCreate' : 'projects.llmAutoProject.create')}</Button>
                {error && <Text size="sm" c="red.8">{error}</Text>}
            </Stack>
        );
    } else {
        body = <NoOffer onOpen={onClose} />;
    }

    return (
        <Modal opened onClose={onClose} title={t('projects.llmAutoProject.title')}>
            <Stack gap="md">
                {body}
                <Group justify="flex-end">
                    <Button variant="default" onClick={onClose}>{t('projects.llmAutoProject.close')}</Button>
                </Group>
            </Stack>
        </Modal>
    );
}
