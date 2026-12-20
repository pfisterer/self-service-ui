import { useEffect, useState } from 'react';
import { useSearch } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Checkbox, Code, Group, Modal, Paper, Select, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { Copy, Download, Plus, Trash2 } from 'lucide-react';
import { formatDateTime } from '/format-date.js';
import { LoadError, Loading, useApiMutation } from '/helper/query-state.jsx';
import { useAuth } from '/providers/auth.jsx';
import { useErrorModal } from '/providers/error-modal.jsx';
import { useConfirm } from '/providers/confirm.jsx';
import { useNodesApi } from '/projects/api-nodes.jsx';
import { useProjectConfig } from '/projects/projects.jsx';
import { projectKeys } from '/projects/query-keys.js';
import { getAuthUserEmail } from '/projects/util-project.jsx';
import { credentialProjects } from '/storage/eligible.js';
import { DEFAULT_LIFETIME, lifetimeHours, lifetimeOptions } from './openstack-lifetimes.js';
import { OPENSTACK_CREDENTIALS_KEY, useOpenstackCredentialsApi } from './api-openstack-credentials.js';

// OpenstackCredentials is the section "OpenStack-Zugangsdaten" of the token page: application credentials of the person's robot twin, one per chosen project, handed out as clouds.yaml (for the openstack CLI and OpenTofu). Only where /v1/config offers them. The clouds.yaml of a new credential lives in this component's state only, until its dialog is closed.
export function OpenstackCredentials() {
    const config = useProjectConfig();
    if (!config?.openstackCredentials) return null;
    return <Section settings={config.openstackCredentials} />;
}

function Section({ settings }) {
    const { t } = useTranslation();
    const { user } = useAuth();
    const api = useOpenstackCredentialsApi();
    const nodesApi = useNodesApi();
    const confirm = useConfirm();
    const config = useProjectConfig();
    const linked = new URLSearchParams(useSearch()).get('project');

    // Shared caches with the object storage page and the act-as provider: the effective tokens say which groups the viewer is in.
    const actAs = useQuery({ queryKey: ['act-as', 'cloud'], queryFn: () => nodesApi.getActAs(), enabled: !!nodesApi, retry: false, staleTime: 5 * 60 * 1000 });
    const mine = useQuery({ queryKey: projectKeys.mine(), queryFn: () => nodesApi.listMine(), enabled: !!nodesApi });
    const list = useQuery({ queryKey: OPENSTACK_CREDENTIALS_KEY, queryFn: () => api.list() });

    const projects = credentialProjects(mine.data?.items, getAuthUserEmail(user), config?.resources, actAs.data?.effective_tokens);
    const [picked, setPicked] = useState(null);
    const [name, setName] = useState('');
    const [lifetime, setLifetime] = useState(DEFAULT_LIFETIME);
    // The clouds.yaml just made: component state only, never a query or mutation result, and gone with the dialog.
    const [fresh, setFresh] = useState(null);

    // The project a link names is chosen as long as the viewer has not chosen themselves.
    const selected = picked ?? (linked && projects.some(p => p.id === linked) ? [linked] : []);
    const options = lifetimeOptions(settings.maxTtlHours, t);
    const effective = options.find(o => o.value === lifetime && !o.disabled)?.value ?? options.find(o => !o.disabled)?.value ?? '';

    const create = useApiMutation({
        mutationFn: async () => { setFresh(await api.create({ node_ids: selected, name: name.trim(), expires_in_hours: lifetimeHours(effective) })); },
        invalidates: [OPENSTACK_CREDENTIALS_KEY],
        onSuccess: () => { setName(''); setPicked([]); },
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

    const canCreate = selected.length > 0 && selected.length <= 20 && name.trim().length > 0 && effective !== '';
    const credentials = list.data ?? [];

    return (
        <Paper shadow="sm" radius="md" withBorder p="md">
            <Stack gap="sm">
                <div>
                    <Title order={3}>{t('projects.osCredentials.title')}</Title>
                    <Text size="sm" c="dimmed" mt={4}>{t('projects.osCredentials.intro')}</Text>
                </div>

                {mine.isPending || actAs.isPending ? <Loading size="sm" /> : mine.isError ? <LoadError query={mine} /> : projects.length === 0 ? (
                    <Alert color="blue" variant="light">{t('projects.osCredentials.noProject')}</Alert>
                ) : (
                    <Stack gap="sm">
                        <Checkbox.Group label={t('projects.osCredentials.projects')} description={t('projects.osCredentials.projectsHint')} value={selected} onChange={setPicked}>
                            <Stack gap={4} mt="xs">
                                {projects.map(p => <Checkbox key={p.id} value={p.id} label={p.name || p.id} />)}
                            </Stack>
                        </Checkbox.Group>
                        <Group align="flex-end" gap="sm" wrap="wrap">
                            <TextInput label={t('projects.osCredentials.name')} maxLength={64} w={260} value={name} onChange={e => setName(e.currentTarget.value)} />
                            <Select label={t('projects.osCredentials.lifetimeLabel')} w={180} data={options} value={effective} allowDeselect={false}
                                onChange={v => setLifetime(v ?? DEFAULT_LIFETIME)} comboboxProps={{ withinPortal: true }} />
                            <Button leftSection={<Plus size={16} />} disabled={!canCreate} loading={create.isPending} onClick={() => create.mutate()}>
                                {t('projects.osCredentials.create')}
                            </Button>
                        </Group>
                    </Stack>
                )}

                {list.isPending && <Loading size="sm" />}
                {list.isError && <LoadError query={list} />}
                {list.isSuccess && (
                    <Table striped highlightOnHover>
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th>{t('projects.osCredentials.name')}</Table.Th>
                                <Table.Th>{t('projects.osCredentials.project')}</Table.Th>
                                <Table.Th>{t('projects.osCredentials.expires')}</Table.Th>
                                <Table.Th />
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {credentials.length === 0 && (
                                <Table.Tr><Table.Td colSpan={4}><Text size="sm" c="dimmed">{t('projects.osCredentials.none')}</Text></Table.Td></Table.Tr>
                            )}
                            {credentials.map(c => (
                                <Table.Tr key={c.id}>
                                    <Table.Td>{c.name}</Table.Td>
                                    <Table.Td>{c.project_name || c.node_id}</Table.Td>
                                    <Table.Td>{c.expires_at ? formatDateTime(c.expires_at) : t('projects.osCredentials.unlimited')}</Table.Td>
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

            <Modal opened={!!fresh} onClose={() => setFresh(null)} closeOnClickOutside={false} title={t('projects.osCredentials.newTitle')} size="xl" centered>
                {fresh && <FreshCloudsYaml yaml={fresh.clouds_yaml} onClose={() => setFresh(null)} />}
            </Modal>
        </Paper>
    );
}

// Hands the file to the browser as a download named clouds.yaml; the Blob lives only for that click.
function downloadYaml(yaml) {
    const url = URL.createObjectURL(new Blob([yaml], { type: 'text/yaml' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'clouds.yaml';
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Revoking right after the click can cancel the download in Safari and older Firefox.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// FreshCloudsYaml is the dialog body after creating: the file once, to download or copy, with the warning that it holds credentials.
export function FreshCloudsYaml({ yaml, onClose }) {
    const { t } = useTranslation();
    const { showError } = useErrorModal();
    const [copied, setCopied] = useState(false);
    useEffect(() => {
        if (!copied) return undefined;
        const id = setTimeout(() => setCopied(false), 2000);
        return () => clearTimeout(id);
    }, [copied]);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(yaml);
            setCopied(true);
        } catch {
            showError(t('projects.osCredentials.copyFailed'));
        }
    };
    return (
        <Stack gap="sm">
            <Alert color="yellow" variant="light" title={t('projects.osCredentials.onceTitle')}>
                <Text size="sm">{t('projects.osCredentials.onceText')}</Text>
                <Text size="sm" fw={600} mt={4}>{t('projects.osCredentials.warning')}</Text>
            </Alert>
            <Code block style={{ maxHeight: 360, overflow: 'auto', whiteSpace: 'pre' }}>{yaml}</Code>
            <Text size="xs" c="dimmed">{t('projects.osCredentials.usage')}</Text>
            <Group justify="flex-end">
                <Button variant="default" leftSection={<Copy size={14} />} onClick={copy}>{copied ? t('projects.osCredentials.copied') : t('projects.osCredentials.copy')}</Button>
                <Button leftSection={<Download size={14} />} onClick={() => downloadYaml(yaml)}>{t('projects.osCredentials.download')}</Button>
                <Button variant="default" onClick={onClose}>{t('projects.osCredentials.close')}</Button>
            </Group>
        </Stack>
    );
}
