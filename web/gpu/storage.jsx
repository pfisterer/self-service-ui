import { useQuery } from '@tanstack/react-query';
import { Paper, Stack, Table, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';
import { Loading, LoadError } from '/helper/query-state.jsx';
import { useGpuApi } from '/gpu/api-gpu.jsx';
import { gpuKeys } from '/gpu/query-keys.js';

// For admins: how full the workspace storage is (llm-management-api, GET /v1/workspaces/storage). Every project with storage has one directory ws-<slug> on the SMB fileserver, limited to the project's workspace storage; the fileserver's usage is booked every 15 minutes.

const gb = (v, digits = 1) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: digits });

// dirShare: how full a directory is against its limit in percent; null without a limit (quota_gib 0).
export function dirShare(d) {
    return d?.quota_gib ? (d.used_gib / d.quota_gib) * 100 : null;
}

function when(t, iso) {
    return iso ? new Date(iso).toLocaleString() : t('gpu.storage.never');
}

export function WorkspaceStorage() {
    const { t } = useTranslation();
    const api = useGpuApi();
    const query = useQuery({ queryKey: gpuKeys.storage(), queryFn: api.storage, staleTime: 5 * 60 * 1000 });
    const r = query.data;
    return (
        <Paper withBorder p="lg" radius="md">
            <Stack gap="md">
                <div>
                    <Title order={4}>{t('gpu.storage.title')}</Title>
                    <Text size="xs" c="dimmed">{t('gpu.storage.hint')}</Text>
                </div>
                {query.isPending ? <Loading size="sm" />
                    : query.isError ? <LoadError query={query} />
                        : (
                            <>
                                <Stack gap={4}>
                                    <Text size="xs" c="dimmed">{t('gpu.storage.files')}</Text>
                                    <Text size="lg" fw={600}>{gb(r.used_gib)} GB</Text>
                                    <Text size="xs" c="dimmed">{t('gpu.storage.asOf', { when: when(t, r.dirs_at) })}</Text>
                                </Stack>
                                {!r.dirs.length ? <Text size="sm" c="dimmed">{t('gpu.storage.noReport')}</Text> : (
                                    <Table.ScrollContainer minWidth={560}>
                                        <Table striped fz="xs">
                                            <Table.Thead>
                                                <Table.Tr>
                                                    <Table.Th>{t('gpu.storage.dir')}</Table.Th>
                                                    <Table.Th ta="right">{t('gpu.storage.used')}</Table.Th>
                                                    <Table.Th ta="right">{t('gpu.storage.quota')}</Table.Th>
                                                    <Table.Th ta="right">{t('gpu.storage.share')}</Table.Th>
                                                </Table.Tr>
                                            </Table.Thead>
                                            <Table.Tbody>
                                                {r.dirs.map(d => {
                                                    const pct = dirShare(d);
                                                    return (
                                                        <Table.Tr key={d.dir}>
                                                            <Table.Td>
                                                                <Text size="xs" fw={d.project ? 500 : undefined}>{d.project ? (d.name || t('gpu.storage.goneProject')) : t('gpu.storage.otherDir')}</Text>
                                                                <Text size="xs" c="dimmed" ff="monospace">{d.dir}</Text>
                                                            </Table.Td>
                                                            <Table.Td ta="right">{gb(d.used_gib, 2)}</Table.Td>
                                                            <Table.Td ta="right">{d.quota_gib ? gb(d.quota_gib, 0) : '—'}</Table.Td>
                                                            <Table.Td ta="right"><Text size="xs" c={pct !== null && pct >= 90 ? 'red' : undefined}>{pct === null ? '—' : `${Math.round(pct)} %`}</Text></Table.Td>
                                                        </Table.Tr>
                                                    );
                                                })}
                                            </Table.Tbody>
                                        </Table>
                                    </Table.ScrollContainer>
                                )}
                                <Text size="xs" c="dimmed">{t('gpu.storage.explain')}</Text>
                            </>
                        )}
            </Stack>
        </Paper>
    );
}
