import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, Badge, Button, Code, Group, Modal, Paper, Stack, Table, Text, Title, UnstyledButton } from '@mantine/core';
import { RefreshCw } from 'lucide-react';
import { formatDateTime } from '/format-date.js';
import { LoadError, Loading, useApiMutation } from '/helper/query-state.jsx';
import { useGroupsApi } from '/groups/api-groups.jsx';
import { groupsKeys } from '/groups/query-keys.js';

// A source the deployment no longer defines (role-provider keeps it with its groups rather than deleting it); older services send no flag, so only an explicit false counts.
const isUnconfigured = (src) => src.configured === false;

// SourceStatus: how the last sync went, as a badge; nothing for a source that has not synced (the local one never does).
export function SourceStatus({ status }) {
    const { t } = useTranslation();
    if (!status) return <Text span size="sm" c="dimmed">–</Text>;
    const color = status === 'ok' ? 'green' : status === 'error' ? 'red' : 'gray';
    return <Badge size="sm" variant="light" color={color}>{t(`groups.sources.status.${status}`, { defaultValue: status })}</Badge>;
}

// SourcesPanel: what admins see of the sources beside the group tree — every source with its kind, groups, last sync and its status, and a source's details and log in a dialog. The sources come from the deployment's configuration, so nothing here creates, changes or deletes one.
export function SourcesPanel({ sources }) {
    const { t } = useTranslation();
    // The source shown in the dialog, kept fresh from the list.
    const [opened, setOpened] = useState(null);
    const open = opened && (sources.data?.find(s => s.id === opened.id) ?? opened);
    return (
        <Paper p="lg" radius="md" withBorder>
            <Title order={3}>{t('groups.sources.title')}</Title>
            <Text size="sm" c="dimmed">{t('groups.sources.intro')}</Text>
            {sources.isPending && <Loading />}
            {sources.isError && <LoadError query={sources} />}
            {sources.data && (
                <Table mt="md" striped highlightOnHover>
                    <Table.Thead>
                        <Table.Tr>
                            <Table.Th>{t('groups.browser.source')}</Table.Th>
                            <Table.Th>{t('groups.browser.kind')}</Table.Th>
                            <Table.Th>{t('groups.browser.groups')}</Table.Th>
                            <Table.Th>{t('groups.browser.lastSync')}</Table.Th>
                            <Table.Th>{t('groups.sources.statusColumn')}</Table.Th>
                        </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                        {sources.data.map(s => (
                            <Table.Tr key={s.id ?? s.name}>
                                <Table.Td>
                                    <Group gap="xs" wrap="nowrap">
                                        {s.id
                                            ? <UnstyledButton onClick={() => setOpened(s)} aria-label={t('groups.sources.open', { name: s.name })}><Text size="sm" fw={500} c="blue">{s.name}</Text></UnstyledButton>
                                            : <Text size="sm" fw={500}>{s.name}</Text>}
                                        {isUnconfigured(s) && <Badge size="sm" variant="light" color="yellow">{t('groups.sources.unconfigured.badge')}</Badge>}
                                    </Group>
                                </Table.Td>
                                <Table.Td><Text size="sm">{s.local ? t('groups.browser.local') : t('groups.browser.synced', { type: s.type })}</Text></Table.Td>
                                <Table.Td>{s.groups}</Table.Td>
                                <Table.Td><Text size="sm">{s.last_synced_at ? formatDateTime(s.last_synced_at) : '–'}</Text></Table.Td>
                                <Table.Td><SourceStatus status={s.last_sync_status} /></Table.Td>
                            </Table.Tr>
                        ))}
                    </Table.Tbody>
                </Table>
            )}
            {open && <SourceModal source={open} onClose={() => setOpened(null)} />}
        </Paper>
    );
}

// SourceModal: one source — what it is, where its data comes from, how its last syncs went — and the one action there is: sync the keycloak source now. Everything else about a source is set in the deployment.
function SourceModal({ source: src, onClose }) {
    const { t } = useTranslation();
    const api = useGroupsApi();
    const sync = useApiMutation({ mutationFn: () => api.syncSource(src.id), invalidates: [groupsKeys.all()] });

    const origin = src.local ? 'local' : src.type === 'keycloak' ? 'keycloak' : 'upload';
    return (
        <Modal opened onClose={onClose} title={t('groups.sources.detailTitle', { name: src.name })} size="xl" centered>
            <Stack gap="md">
                <Table variant="vertical" layout="fixed" withTableBorder>
                    <Table.Tbody>
                        <Table.Tr><Table.Th w={200}>{t('groups.browser.kind')}</Table.Th><Table.Td>{src.local ? t('groups.browser.local') : t('groups.browser.synced', { type: src.type })}</Table.Td></Table.Tr>
                        <Table.Tr><Table.Th>{t('groups.browser.groups')}</Table.Th><Table.Td>{src.groups}</Table.Td></Table.Tr>
                        <Table.Tr>
                            <Table.Th>{t('groups.sources.reservedNames')}</Table.Th>
                            <Table.Td>
                                {(src.reserved_names ?? []).length === 0
                                    ? <Text span size="sm" c="dimmed">{t('groups.sources.noReservedNames')}</Text>
                                    : <Group gap={4}>{src.reserved_names.map(n => <Badge key={n} variant="light" color="gray" tt="none">{n}</Badge>)}</Group>}
                            </Table.Td>
                        </Table.Tr>
                        {src.schedule && <Table.Tr><Table.Th>{t('groups.sources.schedule')}</Table.Th><Table.Td><Code>{src.schedule}</Code></Table.Td></Table.Tr>}
                        {src.dn_email_regexp && <Table.Tr><Table.Th>{t('groups.sources.dnEmailRegexp')}</Table.Th><Table.Td><Code>{src.dn_email_regexp}</Code></Table.Td></Table.Tr>}
                        {src.group_relation_regexp && <Table.Tr><Table.Th>{t('groups.sources.groupRelationRegexp')}</Table.Th><Table.Td><Code>{src.group_relation_regexp}</Code></Table.Td></Table.Tr>}
                        <Table.Tr>
                            <Table.Th>{t('groups.browser.lastSync')}</Table.Th>
                            <Table.Td>
                                <Group gap="xs">
                                    <Text size="sm">{src.last_synced_at ? formatDateTime(src.last_synced_at) : '–'}</Text>
                                    <SourceStatus status={src.last_sync_status} />
                                </Group>
                            </Table.Td>
                        </Table.Tr>
                        <Table.Tr><Table.Th>{t('groups.sources.id')}</Table.Th><Table.Td><Code>{src.id}</Code></Table.Td></Table.Tr>
                    </Table.Tbody>
                </Table>
                <Alert variant="light" color="gray">{t(`groups.sources.origin.${origin}`, { id: src.id, name: src.name })}</Alert>
                {isUnconfigured(src) && <Alert variant="light" color="yellow">{t('groups.sources.unconfigured.message', { name: src.name })}</Alert>}
                {src.type === 'keycloak' && (
                    <Group gap="xs">
                        <Button leftSection={<RefreshCw size={14} />} loading={sync.isPending} onClick={() => sync.mutate()}>{t('groups.sources.syncNow')}</Button>
                    </Group>
                )}
                {!src.local && <SourceLog id={src.id} />}
            </Stack>
        </Modal>
    );
}

// SourceLog: the last sync runs of a source, newest first: when, what changed, and the error of a failed run or the notes of a successful one.
function SourceLog({ id }) {
    const { t } = useTranslation();
    const api = useGroupsApi();
    const log = useQuery({ queryKey: groupsKeys.sourceLog(id), queryFn: async () => (await api.sourceLog(id)) ?? [] });
    return (
        <div>
            <Title order={5} mb="xs">{t('groups.sources.log.title')}</Title>
            {log.isPending && <Loading size="sm" />}
            {log.isError && <LoadError query={log} />}
            {log.data && (
                <Table striped>
                    <Table.Thead>
                        <Table.Tr>
                            <Table.Th>{t('groups.sources.log.started')}</Table.Th>
                            <Table.Th>{t('groups.sources.log.changes')}</Table.Th>
                            <Table.Th>{t('groups.sources.log.result')}</Table.Th>
                        </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                        {log.data.length === 0 && (
                            <Table.Tr><Table.Td colSpan={3}><Text size="sm" c="dimmed">{t('groups.sources.log.none')}</Text></Table.Td></Table.Tr>
                        )}
                        {log.data.map(run => (
                            <Table.Tr key={run.id}>
                                <Table.Td><Text size="sm">{formatDateTime(run.started_at)}</Text></Table.Td>
                                <Table.Td><Text size="sm">{t('groups.sources.log.counts', { added: run.tuples_added ?? 0, removed: run.tuples_removed ?? 0 })}</Text></Table.Td>
                                <Table.Td>
                                    {run.error_message
                                        ? <Text size="sm" c="red">{run.error_message}</Text>
                                        : !run.finished_at
                                            ? <Text size="sm" c="dimmed">{t('groups.sources.log.running')}</Text>
                                            : <Text size="sm">{t('groups.sources.log.ok')}</Text>}
                                    {(run.notes ?? []).map((n, i) => <Text key={i} size="xs" c="dimmed">{n}</Text>)}
                                </Table.Td>
                            </Table.Tr>
                        ))}
                    </Table.Tbody>
                </Table>
            )}
        </div>
    );
}
