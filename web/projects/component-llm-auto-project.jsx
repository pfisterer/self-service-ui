import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Stack, Text } from '@mantine/core';
import { formatError } from '/helper/api-error.js';
import { useNodesApi } from './api-nodes.jsx';
import { projectKeys } from './query-keys.js';

// LlmAutoProjectNotice is the area LLM's line about the personal LLM project (GET /v1/areas/llm/auto-project): shown only while the viewer declined it — they deleted the project the service had created for them, so none is created on its own any more — with the switch that undoes that (DELETE …/declined). Afterwards the next request of the LLM service (chat, Overleaf, a new key) creates it again. Nothing where the API is not there (an older server, a deployment without it) or the viewer never declined.
export function LlmAutoProjectNotice() {
    const { t } = useTranslation();
    const api = useNodesApi();
    const queryClient = useQueryClient();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [done, setDone] = useState(false);
    const query = useQuery({
        queryKey: projectKeys.llmAutoProject(),
        queryFn: () => api.getLlmAutoProject(),
        enabled: !!api?.getLlmAutoProject,
        retry: false,
    });

    async function reset() {
        setBusy(true);
        setError(null);
        try {
            await api.resetLlmDeclined();
            setDone(true);
            await queryClient.invalidateQueries({ queryKey: projectKeys.llmAutoProject() });
        } catch (e) {
            setError(formatError(e));
        } finally {
            setBusy(false);
        }
    }

    if (done) {
        return <Alert color="green" variant="light" p="sm"><Text size="sm">{t('projects.llmAutoProject.resetDone')}</Text></Alert>;
    }
    if (!query.data?.declined) return null;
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
