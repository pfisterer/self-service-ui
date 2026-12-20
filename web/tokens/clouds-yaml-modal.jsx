import { useState } from 'react';
import { Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Anchor, Button, Group, Modal, Select, Stack, Table, Text, TextInput } from '@mantine/core';
import { Plus, Trash2 } from 'lucide-react';
import { formatDateTime } from '/format-date.js';
import { LoadError, Loading, useApiMutation } from '/helper/query-state.jsx';
import { useConfirm } from '/providers/confirm.jsx';
import { useProjectConfig } from '/projects/projects.jsx';
import { nodeTitle } from '/projects/util-project.jsx';
import { DEFAULT_LIFETIME, lifetimeHours, lifetimeOptions } from './openstack-lifetimes.js';
import { OPENSTACK_CREDENTIALS_KEY, useOpenstackCredentialsApi } from './api-openstack-credentials.js';
import { FreshCloudsYaml } from './openstack-credentials.jsx';

// CloudsYamlModal makes the clouds.yaml of one project right where its tile is ("clouds.yaml" on the tile): a name and a lifetime, then the file once, to download or copy, in the same dialog. Below the form the credentials the viewer already has for this project, to delete; the token page (/cloud/tokens) keeps all of them and makes one file for several projects. project: the project, null while closed. The new file lives in this dialog's state only and is gone when it closes.
export function CloudsYamlModal({ project, onClose }) {
    const { t } = useTranslation();
    const [fresh, setFresh] = useState(null);
    // The file is shown only once: a click outside must not throw it away.
    return (
        <Modal opened={!!project} onClose={onClose} closeOnClickOutside={false} size={fresh ? 'xl' : 'lg'} centered
            title={fresh ? t('projects.osCredentials.newTitle') : t('projects.osCredentials.dialogTitle', { name: project ? nodeTitle(project) : '' })}>
            {project && (fresh
                ? <FreshCloudsYaml yaml={fresh.clouds_yaml} onClose={onClose} />
                : <CreateForm project={project} onCreated={setFresh} onClose={onClose} />)}
        </Modal>
    );
}

function CreateForm({ project, onCreated, onClose }) {
    const { t } = useTranslation();
    const config = useProjectConfig();
    const api = useOpenstackCredentialsApi();
    const confirm = useConfirm();
    const [name, setName] = useState('');
    const [lifetime, setLifetime] = useState(DEFAULT_LIFETIME);
    const options = lifetimeOptions(config?.openstackCredentials?.maxTtlHours ?? 0, t);
    const effective = options.find(o => o.value === lifetime && !o.disabled)?.value ?? options.find(o => !o.disabled)?.value ?? '';
    const list = useQuery({ queryKey: OPENSTACK_CREDENTIALS_KEY, queryFn: () => api.list() });
    const create = useApiMutation({
        mutationFn: async () => { onCreated(await api.create({ node_ids: [project.id], name: name.trim(), expires_in_hours: lifetimeHours(effective) })); },
        invalidates: [OPENSTACK_CREDENTIALS_KEY],
    });
    const remove = useApiMutation({ mutationFn: (id) => api.remove(id), invalidates: [OPENSTACK_CREDENTIALS_KEY] });
    async function onDelete(c) {
        const ok = await confirm({
            title: t('projects.osCredentials.deleteTitle'),
            confirmLabel: t('projects.osCredentials.deleteConfirm'),
            message: t('projects.osCredentials.deleteMessage', { name: c.name, project: c.project_name || c.node_id }),
        });
        if (ok) remove.mutate(c.id);
    }
    const canCreate = name.trim().length > 0 && effective !== '';
    const own = (list.data ?? []).filter(c => c.node_id === project.id);
    return (
        <Stack gap="md">
            <Text size="sm" c="dimmed">{t('projects.osCredentials.dialogIntro')}</Text>
            <form onSubmit={(e) => { e.preventDefault(); if (canCreate) create.mutate(); }}>
                <Group align="flex-end" gap="sm" wrap="wrap">
                    <TextInput data-autofocus label={t('projects.osCredentials.name')} description={t('projects.osCredentials.nameHint')} maxLength={64} style={{ flex: '1 1 200px' }}
                        value={name} onChange={e => setName(e.currentTarget.value)} />
                    <Select label={t('projects.osCredentials.lifetimeLabel')} w={160} data={options} value={effective} allowDeselect={false}
                        onChange={v => setLifetime(v ?? DEFAULT_LIFETIME)} comboboxProps={{ withinPortal: true }} />
                    <Button type="submit" leftSection={<Plus size={16} />} disabled={!canCreate} loading={create.isPending}>{t('projects.osCredentials.createFile')}</Button>
                </Group>
            </form>
            <Stack gap={4}>
                <Text size="sm" fw={600}>{t('projects.osCredentials.existing')}</Text>
                {list.isPending && <Loading size="sm" />}
                {list.isError && <LoadError query={list} />}
                {list.isSuccess && own.length === 0 && <Text size="sm" c="dimmed">{t('projects.osCredentials.noneHere')}</Text>}
                {own.length > 0 && (
                    <Table>
                        <Table.Tbody>
                            {own.map(c => (
                                <Table.Tr key={c.id}>
                                    <Table.Td>{c.name}</Table.Td>
                                    <Table.Td><Text size="sm" c="dimmed">{c.expires_at ? t('projects.osCredentials.expiresAt', { date: formatDateTime(c.expires_at) }) : t('projects.osCredentials.unlimited')}</Text></Table.Td>
                                    <Table.Td align="right">
                                        <Button size="xs" variant="subtle" color="red" leftSection={<Trash2 size={14} />}
                                            loading={remove.isPending && remove.variables === c.id} onClick={() => onDelete(c)}>
                                            {t('projects.osCredentials.delete')}
                                        </Button>
                                    </Table.Td>
                                </Table.Tr>
                            ))}
                        </Table.Tbody>
                    </Table>
                )}
            </Stack>
            <Group justify="space-between">
                <Anchor component={Link} href="~/cloud/tokens" size="sm" onClick={onClose}>{t('projects.osCredentials.all')}</Anchor>
                <Button variant="default" onClick={onClose}>{t('projects.osCredentials.close')}</Button>
            </Group>
        </Stack>
    );
}
