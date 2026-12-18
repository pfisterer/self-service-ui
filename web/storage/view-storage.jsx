import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, Anchor, Button, Container, Group, Modal, Paper, SegmentedControl, Select, Stack, Table, Tabs, Text, Title } from '@mantine/core';
import { Plus, Trash2 } from 'lucide-react';
import { formatDateTime } from '/format-date.js';
import { CodeBlock } from '/helper/codeblock.jsx';
import { LoadError, Loading, useApiMutation } from '/helper/query-state.jsx';
import { useAuth } from '/providers/auth.jsx';
import { useActAs } from '/providers/act-as.jsx';
import { useConfirm } from '/providers/confirm.jsx';
import { useNodesApi } from '/projects/api-nodes.jsx';
import { featureOpen, STORAGE } from '/projects/feature-gates.js';
import { useProjectConfig } from '/projects/projects.jsx';
import { projectKeys } from '/projects/query-keys.js';
import { getAuthUserEmail } from '/projects/util-project.jsx';
import { useStorageApi } from './api-storage.js';
import { storageProjects } from './eligible.js';
import { awsCliSessionSnippet, awsCliSnippet, awsProfileName, boto3Snippet, rcloneSnippet } from './snippets.js';
import { useObjectStorageConfig } from './use-object-storage.js';

// The query keys of this page: one prefix per project, so a write refreshes what belongs to it.
const storageKeys = {
    keys: (id) => ['storage', id, 'keys'],
    info: (id) => ['storage', id, 'info'],
};

// StorageView is the page Cloud ▸ Objektspeicher: the S3 keys of one cloud project (create, delete), the ready-made commands for a fresh key, and, once the server has measured it, the usage and the buckets. Buckets and objects are made with an S3 tool, not here.
export function StorageView() {
    const { t } = useTranslation();
    const { user } = useAuth();
    const nodesApi = useNodesApi();
    const config = useProjectConfig();
    // The same query as the act-as provider (shared cache): its effective tokens say which groups the viewer is in. Without an answer only the viewer's own address counts.
    const actAs = useQuery({ queryKey: ['act-as', 'cloud'], queryFn: () => nodesApi.getActAs(), enabled: !!nodesApi, retry: false, staleTime: 5 * 60 * 1000 });
    const mine = useQuery({ queryKey: projectKeys.mine(), queryFn: () => nodesApi.listMine(), enabled: !!nodesApi });
    const [chosen, setChosen] = useState(null);
    // Whether a key is being created: switching the project then would lose its secret.
    const [busy, setBusy] = useState(false);

    // The config is null while it loads; without objectStorage in it (a bookmark on a server without object storage) or with the feature gate storage closed to the viewer there is nothing to show.
    if (config && (!config.objectStorage || !featureOpen(config, STORAGE))) {
        return <Alert color="blue" variant="light">{t('projects.storage.unavailable')}</Alert>;
    }
    if (mine.isPending || actAs.isPending || !config) return <Container size="lg" py="md"><Loading /></Container>;
    if (mine.isError) return <Container size="lg" py="md"><LoadError query={mine} /></Container>;

    const projects = storageProjects(mine.data?.items, getAuthUserEmail(user), config?.resources, actAs.data?.effective_tokens);
    if (projects.length === 0) {
        return (
            <Alert color="blue" variant="light" title={t('projects.storage.noProjectTitle')}>
                <Text size="sm" mb="sm">{t('projects.storage.noProjectText')}</Text>
                <Anchor component={Link} to="/cloud/projects" size="sm">{t('projects.storage.toProjects')}</Anchor>
            </Alert>
        );
    }
    const project = projects.find(p => p.id === chosen) ?? projects[0];
    return (
        <Stack gap="lg">
            <Paper p="lg" radius="md" withBorder>
                <Stack gap="md">
                    <div>
                        <Title order={3}>{t('projects.storage.title')}</Title>
                        <Text size="sm" c="dimmed" mt={4}>{t('projects.storage.intro')}</Text>
                    </div>
                    {/* The whole width, so that a project's full name fits; in the list a longer one wraps. */}
                    {projects.length > 1 && (
                        <Select w="100%" disabled={busy} aria-label={t('projects.storage.project')} allowDeselect={false}
                            value={project.id} onChange={setChosen}
                            data={projects.map(p => ({ value: p.id, label: p.name || p.id }))} />
                    )}
                </Stack>
            </Paper>
            <ProjectStorage key={project.id} project={project} onBusy={setBusy} />
        </Stack>
    );
}

// ProjectStorage is the page for one project; it is keyed by the project, so the fresh secret of one never stays behind when another is chosen.
function ProjectStorage({ project, onBusy }) {
    const { t } = useTranslation();
    const api = useStorageApi();
    const confirm = useConfirm();
    const os = useObjectStorageConfig();
    // While acting on behalf of someone the server refuses new keys (act_as_forbidden): the person makes them in their own sign-in; listing and deleting stay.
    const { actingAs } = useActAs();
    const id = project.id;
    // The secret of a key just created: component state only, never a query or mutation result, and gone with the dialog.
    const [fresh, setFresh] = useState(null);

    const keys = useQuery({ queryKey: storageKeys.keys(id), queryFn: () => api.listKeys(id) });
    const info = useQuery({ queryKey: storageKeys.info(id), queryFn: () => api.getInfo(id) });

    const create = useApiMutation({
        mutationFn: async () => { setFresh(await api.createKey(id)); },
        invalidates: [storageKeys.keys(id)],
    });
    const remove = useApiMutation({
        mutationFn: (access) => api.deleteKey(id, access),
        invalidates: [storageKeys.keys(id)],
    });

    useEffect(() => { onBusy?.(create.isPending); }, [create.isPending, onBusy]);

    async function onDelete(k) {
        const ok = await confirm({
            title: t('projects.storage.deleteTitle'),
            confirmLabel: t('projects.storage.deleteConfirm'),
            message: t('projects.storage.deleteMessage', { access: k.access }),
        });
        if (ok) remove.mutate(k.access);
    }

    const endpoint = info.data?.endpoint || os?.endpoint || '';
    const region = info.data?.region || os?.region || '';

    return (
        <Stack gap="lg">
            <Paper p="lg" radius="md" withBorder>
                <Stack gap={4}>
                    <Text size="sm"><b>{t('projects.storage.endpoint')}:</b> <code>{endpoint}</code></Text>
                    <Text size="sm"><b>{t('projects.storage.region')}:</b> <code>{region}</code></Text>
                    <Text size="xs" c="dimmed">{t('projects.storage.pathStyle')}</Text>
                </Stack>
                <UsageBlock info={info} />
            </Paper>

            <Paper p="lg" radius="md" withBorder>
                <Group justify="space-between" align="flex-end" wrap="wrap">
                    <div>
                        <Title order={4}>{t('projects.storage.keys')}</Title>
                        <Text size="xs" c="dimmed">{t('projects.storage.keysHint')}</Text>
                    </div>
                    {actingAs ? (
                        <Text size="sm" c="dimmed">{t('projects.storage.actingAs')}</Text>
                    ) : (
                        <Button leftSection={<Plus size={16} />} loading={create.isPending} onClick={() => create.mutate()}>
                            {t('projects.storage.create')}
                        </Button>
                    )}
                </Group>
                {keys.isPending && <Loading size="sm" />}
                {keys.isError && <Alert color="red" mt="md">{keys.error?.message}</Alert>}
                {keys.isSuccess && (
                    <Table striped highlightOnHover mt="md">
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th>{t('projects.storage.accessKey')}</Table.Th>
                                <Table.Th>{t('projects.storage.created')}</Table.Th>
                                <Table.Th />
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {keys.data.length === 0 && (
                                <Table.Tr><Table.Td colSpan={3}><Text size="sm" c="dimmed">{t('projects.storage.none')}</Text></Table.Td></Table.Tr>
                            )}
                            {keys.data.map(k => (
                                <Table.Tr key={k.access}>
                                    <Table.Td><code>{k.access}</code></Table.Td>
                                    <Table.Td>{k.created_at ? formatDateTime(k.created_at) : t('projects.storage.createdUnknown')}</Table.Td>
                                    <Table.Td align="right">
                                        <Button size="xs" variant="subtle" color="red" leftSection={<Trash2 size={14} />}
                                            loading={remove.isPending && remove.variables === k.access} onClick={() => onDelete(k)}>
                                            {t('projects.storage.delete')}
                                        </Button>
                                    </Table.Td>
                                </Table.Tr>
                            ))}
                        </Table.Tbody>
                    </Table>
                )}
            </Paper>

            <Modal opened={!!fresh} onClose={() => setFresh(null)} title={t('projects.storage.newTitle')} size={1200} centered>
                {fresh && <FreshKey fresh={fresh} endpoint={endpoint} region={region} profile={awsProfileName(project)} onClose={() => setFresh(null)} />}
            </Modal>
        </Stack>
    );
}

// UsageBlock shows the usage line and the bucket table; nothing while the server has not measured (measured false: no RGW admin or a failed read), where a zero would be a wrong answer.
function UsageBlock({ info }) {
    const { t, i18n } = useTranslation();
    if (info.isError) return <Text size="xs" c="dimmed" mt="sm">{t('projects.storage.usageLoadError')} {info.error?.message}</Text>;
    const d = info.data;
    if (!d?.measured) return null;
    const num = new Intl.NumberFormat(i18n.resolvedLanguage, { maximumFractionDigits: 2 });
    const gb = (bytes) => num.format(bytes / 1024 ** 3);
    const used = num.format(d.used_gb ?? 0);
    return (
        <Stack gap="xs" mt="md">
            <Text size="sm" fw={600}>
                {t('projects.storage.usage')}: {d.limit_gb == null
                    ? t('projects.storage.usageUnlimited', { used })
                    : t('projects.storage.usageText', { used, limit: num.format(d.limit_gb) })}
            </Text>
            <Text size="sm" fw={600}>{t('projects.storage.buckets')}</Text>
            <Table>
                <Table.Thead>
                    <Table.Tr>
                        <Table.Th>{t('projects.storage.bucketName')}</Table.Th>
                        <Table.Th>{t('projects.storage.bucketSize')}</Table.Th>
                        <Table.Th>{t('projects.storage.bucketObjects')}</Table.Th>
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {(d.buckets ?? []).length === 0 && (
                        <Table.Tr><Table.Td colSpan={3}><Text size="sm" c="dimmed">{t('projects.storage.noBuckets')}</Text></Table.Td></Table.Tr>
                    )}
                    {(d.buckets ?? []).map(b => (
                        <Table.Tr key={b.name}>
                            <Table.Td>{b.name}</Table.Td>
                            <Table.Td>{t('projects.storage.bytes', { value: gb(b.bytes) })}</Table.Td>
                            <Table.Td>{num.format(b.objects)}</Table.Td>
                        </Table.Tr>
                    ))}
                </Table.Tbody>
            </Table>
        </Stack>
    );
}

// FreshKey is the dialog body after creating: access key, secret once, and the ready-made snippets with the key filled in: the AWS CLI lasting (profile of the project, every system alike) and for this terminal only (bash/zsh or PowerShell, for pool computers), boto3, rclone.
function FreshKey({ fresh, endpoint, region, profile, onClose }) {
    const { t } = useTranslation();
    const s3 = { endpoint, region, profile, access: fresh.access, secret: fresh.secret };
    const [shell, setShell] = useState('sh');
    return (
        <>
            <Alert color="dhbw" variant="light" title={t('projects.storage.onceTitle')} mb="sm">
                {t('projects.storage.onceText')}
            </Alert>
            <Text size="sm" fw={600}>{t('projects.storage.accessKey')}</Text>
            <CodeBlock language="plaintext" code={fresh.access} />
            <Text size="sm" fw={600} mt="sm">{t('projects.storage.secret')}</Text>
            <CodeBlock language="plaintext" code={fresh.secret} />
            <Text size="sm" fw={600} mt="lg">{t('projects.storage.snippets')}</Text>
            <Text size="xs" c="dimmed" mb={4}>{t('projects.storage.snippetsHint')}</Text>
            <Tabs defaultValue="aws">
                <Tabs.List>
                    <Tabs.Tab value="aws">{t('projects.storage.awsCli')}</Tabs.Tab>
                    <Tabs.Tab value="aws-session">{t('projects.storage.awsCliSession')}</Tabs.Tab>
                    <Tabs.Tab value="boto3">{t('projects.storage.boto3')}</Tabs.Tab>
                    <Tabs.Tab value="rclone">{t('projects.storage.rclone')}</Tabs.Tab>
                </Tabs.List>
                <Tabs.Panel value="aws" pt="xs">
                    <CodeBlock language="bash" code={awsCliSnippet(s3)} nowrap />
                    <Text size="xs" c="dimmed" mt={4}>{t('projects.storage.awsCliHint', { profile })}</Text>
                </Tabs.Panel>
                <Tabs.Panel value="aws-session" pt="xs">
                    <SegmentedControl size="xs" mb="xs" value={shell} onChange={setShell} aria-label={t('projects.storage.shell')}
                        data={[{ value: 'sh', label: 'bash / zsh' }, { value: 'powershell', label: 'PowerShell' }]} />
                    <CodeBlock language={shell === 'powershell' ? 'powershell' : 'bash'} code={awsCliSessionSnippet(s3, shell)} nowrap />
                    <Text size="xs" c="dimmed" mt={4}>{t('projects.storage.awsCliSessionHint')}</Text>
                </Tabs.Panel>
                <Tabs.Panel value="boto3" pt="xs"><CodeBlock language="plaintext" code={boto3Snippet(s3)} nowrap /></Tabs.Panel>
                <Tabs.Panel value="rclone" pt="xs"><CodeBlock language="ini" code={rcloneSnippet(s3)} nowrap /></Tabs.Panel>
            </Tabs>
            <Group mt="lg" justify="flex-end">
                <Button variant="default" onClick={onClose}>{t('projects.storage.close')}</Button>
            </Group>
        </>
    );
}
