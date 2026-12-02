import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, Badge, Button, Code, Group, Modal, Paper, Select, Stack, Table, TagsInput, Text, TextInput, Title, UnstyledButton } from '@mantine/core';
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { formatDateTime } from '/format-date.js';
import { formatError } from '/helper/api-error.js';
import { LoadError, Loading, useApiMutation } from '/helper/query-state.jsx';
import { useConfirm } from '/providers/confirm.jsx';
import { useGroupsApi } from '/groups/api-groups.jsx';
import { groupsKeys } from '/groups/query-keys.js';

// The same shape the service accepts for a source name: it is the key of the source's upload token in the deployment, so no "=" or ",".
export const SOURCE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

// The sources an admin may change: CSV and LDIF. The local and the keycloak source come from the deployment's configuration.
const isMaintained = (src) => src.type === 'csv' || src.type === 'ldif';

// SourceStatus: how the last sync went, as a badge; nothing for a source that has not synced (the local one never does).
export function SourceStatus({ status }) {
    const { t } = useTranslation();
    if (!status) return <Text span size="sm" c="dimmed">–</Text>;
    const color = status === 'ok' ? 'green' : status === 'error' ? 'red' : 'gray';
    return <Badge size="sm" variant="light" color={color}>{t(`groups.sources.status.${status}`, { defaultValue: status })}</Badge>;
}

// SourcesPanel: what admins see of the sources beside the group tree — every source with its kind, groups, last sync and its status, a new CSV or LDIF source, and a source's details, log and actions in a dialog.
export function SourcesPanel({ sources }) {
    const { t } = useTranslation();
    const [creating, setCreating] = useState(false);
    // The source shown in the dialog, kept fresh from the list; a source just created is shown as the service returned it until the list has it.
    const [opened, setOpened] = useState(null);
    const open = opened && (sources.data?.find(s => s.id === opened.id) ?? opened);
    return (
        <Paper p="lg" radius="md" withBorder>
            <Group justify="space-between" align="flex-start" wrap="wrap">
                <div>
                    <Title order={3}>{t('groups.sources.title')}</Title>
                    <Text size="sm" c="dimmed">{t('groups.sources.intro')}</Text>
                </div>
                <Button variant="default" leftSection={<Plus size={16} />} onClick={() => setCreating(true)}>{t('groups.sources.create')}</Button>
            </Group>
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
                                    {s.id
                                        ? <UnstyledButton onClick={() => setOpened(s)} aria-label={t('groups.sources.open', { name: s.name })}><Text size="sm" fw={500} c="blue">{s.name}</Text></UnstyledButton>
                                        : <Text size="sm" fw={500}>{s.name}</Text>}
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
            {creating && <SourceFormModal onClose={() => setCreating(false)} onSaved={(src) => { setCreating(false); setOpened(src); }} />}
            {open && <SourceModal source={open} onClose={() => setOpened(null)} />}
        </Paper>
    );
}

// SourceModal: one source — what it is, where its data comes from, how its last syncs went — and what an admin may do with it: change or delete a CSV or LDIF source, sync the keycloak source now.
function SourceModal({ source: src, onClose }) {
    const { t } = useTranslation();
    const api = useGroupsApi();
    const confirm = useConfirm();
    const [editing, setEditing] = useState(false);
    const invalidates = [groupsKeys.all()];
    const sync = useApiMutation({ mutationFn: () => api.syncSource(src.id), invalidates });
    const remove = useApiMutation({ mutationFn: () => api.deleteSource(src.id), invalidates, onSuccess: onClose });
    const maintained = isMaintained(src);

    async function onDelete() {
        const ok = await confirm({
            title: t('groups.sources.delete.title', { name: src.name }),
            confirmLabel: t('groups.sources.delete.confirm'),
            message: t('groups.sources.delete.message', { name: src.name, count: src.groups }),
        });
        if (ok) remove.mutate();
    }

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
                <Group gap="xs">
                    {src.type === 'keycloak' && (
                        <Button leftSection={<RefreshCw size={14} />} loading={sync.isPending} onClick={() => sync.mutate()}>{t('groups.sources.syncNow')}</Button>
                    )}
                    {maintained && <Button variant="default" leftSection={<Pencil size={14} />} onClick={() => setEditing(true)}>{t('groups.sources.edit')}</Button>}
                    {maintained && (
                        <Button variant="subtle" color="red" leftSection={<Trash2 size={14} />} loading={remove.isPending} onClick={onDelete}>{t('groups.sources.delete.button')}</Button>
                    )}
                </Group>
                {!src.local && <SourceLog id={src.id} />}
            </Stack>
            {editing && <SourceFormModal source={src} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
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

// SourceFormModal: a new CSV or LDIF source, or a change of one. The type is fixed once the source exists; the regexps belong to LDIF only. Errors stay in the dialog, beside the fields to correct.
function SourceFormModal({ source, onClose, onSaved }) {
    const { t } = useTranslation();
    const api = useGroupsApi();
    const [name, setName] = useState(source?.name ?? '');
    const [type, setType] = useState(source?.type ?? 'csv');
    const [dnEmailRegexp, setDnEmailRegexp] = useState(source?.dn_email_regexp ?? '');
    const [groupRelationRegexp, setGroupRelationRegexp] = useState(source?.group_relation_regexp ?? '');
    const [reservedNames, setReservedNames] = useState(source?.reserved_names ?? []);
    const ldif = type === 'ldif';
    const values = () => ({
        name: name.trim(), type,
        dnEmailRegexp: ldif ? dnEmailRegexp.trim() : '',
        groupRelationRegexp: ldif ? groupRelationRegexp.trim() : '',
        reservedNames,
    });
    const save = useApiMutation({
        mutationFn: () => (source ? api.updateSource(source.id, values()) : api.createSource(values())),
        invalidates: [groupsKeys.all()],
        onSuccess: (saved) => onSaved(saved),
        reportErrors: 'inline',
    });
    const nameOk = SOURCE_NAME.test(name.trim());
    const renamed = source && name.trim() !== source.name;

    return (
        <Modal opened onClose={onClose} title={source ? t('groups.sources.form.editTitle', { name: source.name }) : t('groups.sources.form.createTitle')} size="lg" centered>
            <Stack gap="sm">
                <TextInput label={t('groups.sources.form.name')} description={t('groups.sources.form.nameHint')} required data-autofocus
                    value={name} onChange={e => setName(e.currentTarget.value)}
                    error={name && !nameOk ? t('groups.sources.form.nameInvalid') : null} />
                {renamed && <Alert variant="light" color="yellow">{t('groups.sources.form.renameWarning')}</Alert>}
                {!source && (
                    <Select label={t('groups.sources.form.type')} allowDeselect={false} value={type} onChange={setType}
                        data={[{ value: 'csv', label: 'CSV' }, { value: 'ldif', label: 'LDIF' }]} />
                )}
                {ldif && <>
                    <TextInput label={t('groups.sources.dnEmailRegexp')} description={t('groups.sources.form.dnEmailRegexpHint')} required
                        value={dnEmailRegexp} onChange={e => setDnEmailRegexp(e.currentTarget.value)} />
                    <TextInput label={t('groups.sources.groupRelationRegexp')} description={t('groups.sources.form.groupRelationRegexpHint')}
                        value={groupRelationRegexp} onChange={e => setGroupRelationRegexp(e.currentTarget.value)} />
                </>}
                <TagsInput label={t('groups.sources.reservedNames')} description={t('groups.sources.form.reservedNamesHint')}
                    value={reservedNames} onChange={setReservedNames} splitChars={[',', ' ']} clearable />
                <Text size="xs" c="dimmed">{t('groups.sources.form.uploadHint')}</Text>
                {save.error && <Alert variant="light" color="red">{formatError(save.error)}</Alert>}
                <Group justify="flex-end" mt="md">
                    <Button variant="default" onClick={onClose}>{t('groups.cancel')}</Button>
                    <Button disabled={!nameOk || (ldif && !dnEmailRegexp.trim())} loading={save.isPending} onClick={() => save.mutate()}>
                        {source ? t('groups.edit.save') : t('groups.sources.form.submit')}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
