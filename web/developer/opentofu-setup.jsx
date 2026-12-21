import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Code, Group, Modal, Paper, Select, Stack, Text } from '@mantine/core';
import { Copy, Download, Terminal } from 'lucide-react';
import { dyndnsKeys } from '/dyndns/query-keys.js';
import { useZonesApi } from '/dyndns/api-zones.jsx';
import { formatDate } from '/format-date.js';
import { downloadTextFile } from '/helper/download-file.js';
import { useNodesApi } from '/projects/api-nodes.jsx';
import { useProjectConfig } from '/projects/projects.jsx';
import { projectKeys } from '/projects/query-keys.js';
import { getAuthUserEmail } from '/projects/util-project.jsx';
import { useAuth } from '/providers/auth.jsx';
import { useErrorModal } from '/providers/error-modal.jsx';
import { credentialProjects } from '/storage/eligible.js';
import { TOKEN_SCOPES } from '/tokens/scopes.js';
import { DEFAULT_LIFETIME, scopeLifetimes } from '/tokens/token-scope-panel.jsx';
import { buildCredentialsFile, buildExampleMainTf, publicApiUrls } from './opentofu-files.js';

// useOpenTofuSetup says whether OpenTofu can be set up here: both APIs (projects and DNS) and the public address of both known; { nodesApi, zonesApi, urls } then, else null. Without both APIs there is no complete set of credentials to offer, and without the addresses the file would carry a guess.
export function useOpenTofuSetup() {
    const nodesApi = useNodesApi();
    const zonesApi = useZonesApi();
    if (!nodesApi || !zonesApi) return null;
    const urls = publicApiUrls(window.appconfig);
    if (!urls.osMgt || !urls.dns) return null;
    return { nodesApi, zonesApi, urls };
}

// OpenTofuSetup is the card "Für OpenTofu einrichten" of the developer page: its button opens the OpenTofu dialog (OpenTofuDialog). Nothing where OpenTofu cannot be set up.
export function OpenTofuSetup() {
    const { t } = useTranslation();
    const setup = useOpenTofuSetup();
    const [opened, setOpened] = useState(false);
    if (!setup) return null;
    return (
        <Paper withBorder radius="md" p="md">
            <Group justify="space-between" align="center" wrap="wrap">
                <div style={{ flex: 1, minWidth: 240 }}>
                    <Text fw={700}>{t('opentofu.title')}</Text>
                    <Text size="sm" c="dimmed">{t('opentofu.intro')}</Text>
                </div>
                <Button leftSection={<Terminal size={14} />} onClick={() => setOpened(true)}>{t('opentofu.open')}</Button>
            </Group>
            <OpenTofuDialog setup={setup} opened={opened} onClose={() => setOpened(false)} />
        </Paper>
    );
}

// OpenTofuModal is the OpenTofu dialog on its own, for the "CLI" menu of a cloud project's tile. Nothing where OpenTofu cannot be set up.
export function OpenTofuModal({ opened, onClose }) {
    const setup = useOpenTofuSetup();
    if (!setup) return null;
    return <OpenTofuDialog setup={setup} opened={opened} onClose={onClose} />;
}

// OpenTofuDialog: one click makes an API token for each of the two services the provider pfisterer/dhbwcloud talks to (projects API and DNS API, same lifetime, not read-only) and hands out ~/.config/dhbw-cloud/credentials.json plus an example main.tf. The tokens and the files live in this component's state only, until the dialog is closed.
function OpenTofuDialog({ setup, opened, onClose }) {
    const { t } = useTranslation();
    const { nodesApi, zonesApi, urls } = setup;
    const { user } = useAuth();
    const config = useProjectConfig();
    const queryClient = useQueryClient();
    const [lifetime, setLifetime] = useState(DEFAULT_LIFETIME);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState('');
    // The two files just made: component state only, never a query result, and gone with the dialog.
    const [files, setFiles] = useState(null);

    // Same cache as the project list; only to put the project IDs into the example.
    const mine = useQuery({ queryKey: projectKeys.mine(), queryFn: () => nodesApi.listMine(), enabled: opened });
    const actAs = useQuery({ queryKey: ['act-as', 'cloud'], queryFn: () => nodesApi.getActAs(), enabled: opened, retry: false, staleTime: 5 * 60 * 1000 });
    const projects = credentialProjects(mine.data?.items, getAuthUserEmail(user), config?.resources, actAs.data?.effective_tokens).map(p => ({ id: p.id, name: p.name }));

    // What both services accept: the choices of the two real token scopes, so a service that stops allowing one drops it here too.
    const scopes = ['projects', 'dns'].map(id => TOKEN_SCOPES.find(s => s.id === id) ?? {});
    const options = scopeLifetimes(scopes[0], t).filter(o => scopeLifetimes(scopes[1], t).some(x => x.value === o.value));

    function close() {
        onClose();
        setFiles(null);
        setProblem('');
    }

    // Both tokens or none: when the second cannot be made, the first is deleted again, so no unused token stays behind.
    async function create() {
        setBusy(true);
        setProblem('');
        const body = { readOnly: false, description: `OpenTofu (${formatDate(new Date())})`, ttlHours: Number(lifetime) };
        let first;
        try {
            first = await nodesApi.createApiToken(body);
            const second = await zonesApi.createToken(body);
            setFiles({
                credentials: buildCredentialsFile({ osMgt: { url: urls.osMgt, token: first.token_string }, dns: { url: urls.dns, token: second.token_string } }),
                mainTf: buildExampleMainTf(projects),
            });
        } catch (e) {
            let cleaned = true;
            if (first?.id !== undefined) {
                try { await nodesApi.deleteApiToken(first.id); } catch { cleaned = false; }
            }
            setProblem(t(cleaned ? 'opentofu.failed' : 'opentofu.failedLeftover', { message: e?.message || '' }));
        } finally {
            setBusy(false);
            queryClient.invalidateQueries({ queryKey: projectKeys.apiTokens() });
            queryClient.invalidateQueries({ queryKey: dyndnsKeys.tokens() });
        }
    }

    return (
        <Modal opened={opened} onClose={close} closeOnClickOutside={false} title={t('opentofu.dialogTitle')} size="xl" centered>
            {files ? <Files files={files} onClose={close} /> : (
                <Stack gap="sm">
                    <Text size="sm">{t('opentofu.explain')}</Text>
                    <Select label={t('opentofu.lifetime')} w={200} data={options} value={lifetime} allowDeselect={false}
                        onChange={v => setLifetime(v ?? DEFAULT_LIFETIME)} comboboxProps={{ withinPortal: true }} />
                    {problem && <Alert color="red" variant="light">{problem}</Alert>}
                    <Group justify="flex-end">
                        <Button variant="default" onClick={close}>{t('opentofu.cancel')}</Button>
                        <Button loading={busy} onClick={create}>{t('opentofu.create')}</Button>
                    </Group>
                </Stack>
            )}
        </Modal>
    );
}

// Files is the dialog body after creating: both files once, to download or copy, with the warning that credentials.json holds credentials.
function Files({ files, onClose }) {
    const { t } = useTranslation();
    return (
        <Stack gap="sm">
            <Alert color="yellow" variant="light" title={t('opentofu.onceTitle')}>
                <Text size="sm">{t('opentofu.onceText')}</Text>
                <Text size="sm" fw={600} mt={4}>{t('opentofu.warning')}</Text>
            </Alert>
            <FileBlock name="credentials.json" text={files.credentials} type="application/json" hint={t('opentofu.credentialsHint')} />
            <FileBlock name="main.tf" text={files.mainTf} type="text/plain" hint={t('opentofu.mainTfHint')} />
            <Group justify="flex-end">
                <Button variant="default" onClick={onClose}>{t('opentofu.close')}</Button>
            </Group>
        </Stack>
    );
}

function FileBlock({ name, text, type, hint }) {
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
            await navigator.clipboard.writeText(text);
            setCopied(true);
        } catch {
            showError(t('opentofu.copyFailed'));
        }
    };
    return (
        <Stack gap={4}>
            <Group justify="space-between" align="center" wrap="wrap">
                <Text fw={600} ff="monospace" size="sm">{name}</Text>
                <Group gap="xs">
                    <Button size="xs" variant="default" leftSection={<Copy size={14} />} onClick={copy} aria-label={t('opentofu.copyFile', { name })}>
                        {copied ? t('opentofu.copied') : t('opentofu.copy')}
                    </Button>
                    <Button size="xs" leftSection={<Download size={14} />} onClick={() => downloadTextFile(name, text, type)} aria-label={t('opentofu.downloadFile', { name })}>
                        {t('opentofu.download')}
                    </Button>
                </Group>
            </Group>
            <Text size="xs" c="dimmed">{hint}</Text>
            <Code block style={{ maxHeight: 280, overflow: 'auto', whiteSpace: 'pre' }}>{text}</Code>
        </Stack>
    );
}
