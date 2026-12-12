import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Container, Group, Paper, Select, Stack, Text, TextInput, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '/format-date.js';
import { useGpuApi } from '/gpu/api-gpu.jsx';
import { gpuKeys } from '/gpu/query-keys.js';

// The maintenance of the workspaces (llm-management-api /v1/maintenance): while it is on, no workspace and no batch job starts, running ones keep running. Everybody in the area sees a notice; admins switch it on the GPU administration page.

// useMaintenance reads the switch once a minute; a failed read shows nothing (the notice is a courtesy, the service refuses anyway).
export function useMaintenance() {
    const api = useGpuApi();
    return useQuery({ queryKey: gpuKeys.maintenance(), queryFn: () => api.maintenance(), enabled: !!api.maintenance, refetchInterval: 60 * 1000, staleTime: 30 * 1000, retry: false });
}

// maintenanceText is the notice's sentence: with its end when there is one, and the admins' note.
export function maintenanceText(t, m) {
    const base = m.until ? t('gpu.maintenance.noticeUntil', { when: formatDateTime(m.until) }) : t('gpu.maintenance.noticeOpen');
    return m.message ? `${base} ${m.message}` : base;
}

// MaintenanceNotice is the notice above the workspace pages while the maintenance holds.
export function MaintenanceNotice() {
    const { t } = useTranslation();
    const m = useMaintenance().data;
    if (!m?.on) return null;
    return (
        <Container size="lg" pt="md">
            <Alert color="orange" variant="light" title={t('gpu.maintenance.title')} data-testid="maintenance-notice">
                {maintenanceText(t, m)}
            </Alert>
        </Container>
    );
}

const DURATIONS = ['30', '60', '120', '240', 'open'];

// MaintenanceAdmin is the switch for admins: on for a while (or until switched off) with a note, and off.
export function MaintenanceAdmin() {
    const { t } = useTranslation();
    const api = useGpuApi();
    const qc = useQueryClient();
    const query = useMaintenance();
    const [duration, setDuration] = useState('60');
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const done = (data) => { setError(''); qc.setQueryData(gpuKeys.maintenance(), data); };
    const fail = (e) => setError(e?.message || String(e));
    const on = useMutation({ mutationFn: () => api.maintenanceOn({ ...(duration === 'open' ? {} : { minutes: Number(duration) }), message: message.trim() }), onSuccess: done, onError: fail });
    const off = useMutation({ mutationFn: () => api.maintenanceOff(), onSuccess: done, onError: fail });
    const m = query.data;

    return (
        <Paper withBorder p="lg" radius="md">
            <Stack gap="sm">
                <div>
                    <Title order={4}>{t('gpu.maintenance.adminTitle')}</Title>
                    <Text size="xs" c="dimmed">{t('gpu.maintenance.adminHint')}</Text>
                </div>
                {error && <Alert color="red" variant="light" withCloseButton onClose={() => setError('')}>{error}</Alert>}
                {m?.on ? (
                    <>
                        <Alert color="orange" variant="light">{maintenanceText(t, m)}</Alert>
                        <Text size="xs" c="dimmed">{t('gpu.maintenance.since', { when: formatDateTime(m.since), by: m.by || '?' })}</Text>
                        <Group>
                            <Button color="teal" loading={off.isPending} onClick={() => off.mutate()}>{t('gpu.maintenance.switchOff')}</Button>
                        </Group>
                    </>
                ) : (
                    <>
                        <Text size="sm">{t('gpu.maintenance.offNow')}</Text>
                        <Group align="flex-end" wrap="wrap">
                            <Select label={t('gpu.maintenance.duration')} data={DURATIONS.map(d => ({ value: d, label: t(`gpu.maintenance.durations.${d}`) }))} value={duration} onChange={(v) => setDuration(v ?? '60')} allowDeselect={false} w={180} />
                            <TextInput label={t('gpu.maintenance.message')} placeholder={t('gpu.maintenance.messagePlaceholder')} value={message} onChange={(e) => setMessage(e.currentTarget.value)} maxLength={500} style={{ flex: 1, minWidth: 240 }} />
                            <Button color="orange" loading={on.isPending} onClick={() => on.mutate()}>{t('gpu.maintenance.switchOn')}</Button>
                        </Group>
                    </>
                )}
            </Stack>
        </Paper>
    );
}
