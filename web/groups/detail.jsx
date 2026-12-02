import { useState } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { DatePickerInput } from '@mantine/dates';
import { Alert, Anchor, Badge, Button, Container, Group, Modal, Paper, Select, Stack, Table, Tabs, Text, TextInput, Textarea, Title } from '@mantine/core';
import { ArrowLeft, Calendar, Pencil, Plus, Trash2 } from 'lucide-react';
import dayjs from 'dayjs';
import { formatDate, formatDateTime } from '/format-date.js';
import { LoadError, Loading, useApiMutation } from '/helper/query-state.jsx';
import { PrincipalTokenAutocomplete } from '/helper/principal-token-autocomplete.jsx';
import { useConfirm } from '/providers/confirm.jsx';
import { useGroupsApi } from '/groups/api-groups.jsx';
import { groupsKeys } from '/groups/query-keys.js';
import { useGroupsMe } from '/groups/use-groups-me.jsx';
import { TokenText, tokenKind, tokenValue } from '/groups/tokens.jsx';

// What somebody types is completed to a token: an address is a person, anything else without a prefix a group. The service checks the rest.
export function asToken(raw) {
    const v = (raw ?? '').trim();
    if (!v || v.includes(':')) return v;
    return v.includes('@') ? `user:${v.toLowerCase()}` : `group:${v.toLowerCase()}`;
}

// A group kind as the UI's language names it; one it has no text for is shown as stored.
export function kindText(t, kind) {
    return t(`groups.groupKinds.${kind}`, { defaultValue: kind });
}

// KindSelect offers the configured kinds of a group and "none"; for admins only, since consumers take a person's course or study programme from it.
export function KindSelect({ kinds, value, onChange }) {
    const { t } = useTranslation();
    // "none" is a value of its own: an empty one would read as no selection.
    const NONE = '__none__';
    const data = [{ value: NONE, label: t('groups.groupKind.none') }, ...kinds.map(k => ({ value: k, label: kindText(t, k) }))];
    return <Select label={t('groups.groupKind.label')} description={t('groups.groupKind.hint')} data={data} value={value || NONE} onChange={v => onChange(!v || v === NONE ? '' : v)} allowDeselect={false} />;
}

// A role as the UI's language names it; one it has no text for is shown as stored.
export function relationText(t, relation) {
    if (!relation || relation === 'member') return t('groups.relationMember');
    return t(`projects.relations.${relation}`, { defaultValue: relation });
}

// The end of the chosen day, so "until 31 March" includes 31 March.
export function endOfDay(date) {
    return date ? dayjs(date).endOf('day').toDate() : null;
}

// GroupDetail: one group — its entries, everyone it counts in the end, who maintains it, who may look at its members, and what happened to it. A group of a sync source (admins see every source) is read-only: it changes at its source, except for who may view its members, which admins set here. A group the caller may only look at (view_only: a viewer, or the manager or viewer of a group it is nested in) is read-only too, without its history. Embedded, it is the right-hand side of the admins' browser, without a page of its own.
export function GroupDetail({ params, embedded = false }) {
    const id = decodeURIComponent(params.id);
    const { t } = useTranslation();
    const api = useGroupsApi();
    const confirm = useConfirm();
    const [, navigate] = useLocation();
    const requestedTab = new URLSearchParams(useSearch()).get('tab');
    const [editing, setEditing] = useState(false);

    const detail = useQuery({ queryKey: groupsKeys.detail(id), queryFn: () => api.getGroup(id) });
    const remove = useApiMutation({
        mutationFn: () => api.deleteGroup(id),
        invalidates: [groupsKeys.all()],
        onSuccess: () => navigate('/'),
    });

    const Frame = embedded ? EmbeddedFrame : PageFrame;
    if (detail.isPending) return <Frame><Loading /></Frame>;
    if (detail.isError) return <Frame><LoadError query={detail} /></Frame>;

    // ?? rather than defaults: a default only covers a missing field, and older role providers answered "managers": null for a group nobody maintains.
    const { group, may_delete: mayDelete, editable, view_only: viewOnly } = detail.data;
    // Viewers are the one thing admins set on a sync source's group too; an older role provider without the field leaves them with the rest.
    const viewersEditable = detail.data.viewers_editable ?? editable;
    const memberships = detail.data.memberships ?? [];
    const managers = detail.data.managers ?? [];
    const viewers = detail.data.viewers ?? [];
    const readOnly = !editable;
    // Every tab has its own address, /groups/<id>?tab=viewers, to link to; the first tab is the group's plain address. A tab the caller does not get (history for a viewer) or an unknown one opens the first.
    const tabs = ['entries', 'effective', 'managers', 'viewers', ...(viewOnly ? [] : ['history'])];
    const tab = tabs.includes(requestedTab) ? requestedTab : 'entries';
    const selectTab = (v) => navigate(`/${encodeURIComponent(group.id)}${v === 'entries' ? '' : `?tab=${v}`}`, { replace: true });

    async function onDelete() {
        const ok = await confirm({
            title: t('groups.delete.title'),
            confirmLabel: t('groups.delete.confirm'),
            message: t('groups.delete.message', { id: group.id }),
        });
        if (ok) remove.mutate();
    }

    return (
        <Frame>
            <Stack gap="lg">
                <Paper p="lg" radius="md" withBorder>
                    <Group justify="space-between" align="flex-start" wrap="wrap">
                        <div>
                            <Group gap="xs">
                                <Title order={3}>{group.id}</Title>
                                {group.source_name && <Badge variant="light">{group.source_name}</Badge>}
                                {group.kind && <Badge variant="outline" color="gray">{kindText(t, group.kind)}</Badge>}
                            </Group>
                            {group.display_name && group.display_name !== group.id && <Text fw={500}>{group.display_name}</Text>}
                            {group.description && <Text size="sm" c="dimmed">{group.description}</Text>}
                            <Text size="xs" c="dimmed" mt={4}>{t('groups.detail.token', { token: group.token })}</Text>
                        </div>
                        {!readOnly && <Group gap="xs">
                            <Button variant="default" leftSection={<Pencil size={14} />} onClick={() => setEditing(true)}>{t('groups.detail.edit')}</Button>
                            {mayDelete && (
                                <Button variant="subtle" color="red" leftSection={<Trash2 size={14} />} loading={remove.isPending} onClick={onDelete}>
                                    {t('groups.delete.button')}
                                </Button>
                            )}
                        </Group>}
                    </Group>
                    {readOnly && (
                        <Alert variant="light" color="gray" mt="md">
                            {viewOnly
                                ? t('groups.detail.viewOnly')
                                : t(viewersEditable ? 'groups.detail.readOnlyViewers' : 'groups.detail.readOnly', { source: group.source_name || '?' })}
                        </Alert>
                    )}
                    {/* A sync source's group without entries that viewers still point at: most likely one its source no longer delivers, which the role provider keeps only for them (it does not record whether the source still has it). */}
                    {!editable && group.source_name && memberships.length === 0 && viewers.length > 0 && (
                        <Alert variant="light" color="yellow" mt="sm">{t('groups.detail.emptyKept', { source: group.source_name })}</Alert>
                    )}
                </Paper>

                <Tabs value={tab} onChange={selectTab} keepMounted={false}>
                    <Tabs.List>
                        <Tabs.Tab value="entries">{t('groups.tabs.entries', { count: memberships.length })}</Tabs.Tab>
                        <Tabs.Tab value="effective">{t('groups.tabs.effective')}</Tabs.Tab>
                        <Tabs.Tab value="managers">{t('groups.tabs.managers', { count: managers.length })}</Tabs.Tab>
                        <Tabs.Tab value="viewers">{t('groups.tabs.viewers', { count: viewers.length })}</Tabs.Tab>
                        {!viewOnly && <Tabs.Tab value="history">{t('groups.tabs.history')}</Tabs.Tab>}
                    </Tabs.List>
                    <Tabs.Panel value="entries" pt="md"><Entries id={group.id} memberships={memberships} readOnly={readOnly} /></Tabs.Panel>
                    <Tabs.Panel value="effective" pt="md"><Effective id={group.id} /></Tabs.Panel>
                    <Tabs.Panel value="managers" pt="md"><Holders kind="managers" id={group.id} holders={managers} readOnly={readOnly} /></Tabs.Panel>
                    <Tabs.Panel value="viewers" pt="md"><Holders kind="viewers" id={group.id} holders={viewers} readOnly={!viewersEditable} /></Tabs.Panel>
                    {!viewOnly && <Tabs.Panel value="history" pt="md"><History id={group.id} /></Tabs.Panel>}
                </Tabs>
            </Stack>
            {editing && <EditGroupModal group={group} onClose={() => setEditing(false)} />}
        </Frame>
    );
}

function PageFrame({ children }) {
    return (
        <Container size="lg" py="md">
            <BackLink />
            <div style={{ marginTop: 'var(--mantine-spacing-xs)' }}>{children}</div>
        </Container>
    );
}

function EmbeddedFrame({ children }) {
    return <div>{children}</div>;
}

function BackLink() {
    const { t } = useTranslation();
    return (
        <Anchor component={Link} to="/" size="sm">
            <Group gap={4} component="span"><ArrowLeft size={14} />{t('groups.detail.back')}</Group>
        </Anchor>
    );
}

function EditGroupModal({ group, onClose }) {
    const { t } = useTranslation();
    const api = useGroupsApi();
    const [displayName, setDisplayName] = useState(group.display_name === group.id ? '' : group.display_name);
    const [description, setDescription] = useState(group.description ?? '');
    const { isAdmin, kinds } = useGroupsMe();
    const mayKind = isAdmin && kinds.length > 0;
    const [kind, setKind] = useState(group.kind ?? '');
    const save = useApiMutation({
        mutationFn: () => api.updateGroup(group.id, { displayName: displayName.trim(), description: description.trim(), kind: mayKind ? kind : undefined }),
        invalidates: [groupsKeys.all()],
        onSuccess: onClose,
    });
    return (
        <Modal opened onClose={onClose} title={t('groups.edit.title', { id: group.id })} centered>
            <Stack gap="sm">
                <TextInput label={t('groups.create.displayName')} value={displayName} onChange={e => setDisplayName(e.currentTarget.value)} data-autofocus />
                <Textarea label={t('groups.create.description')} autosize minRows={2} value={description} onChange={e => setDescription(e.currentTarget.value)} />
                {mayKind && <KindSelect kinds={kinds} value={kind} onChange={setKind} />}
                <Group justify="flex-end" mt="md">
                    <Button variant="default" onClick={onClose}>{t('groups.cancel')}</Button>
                    <Button loading={save.isPending} onClick={() => save.mutate()}>{t('groups.edit.save')}</Button>
                </Group>
            </Stack>
        </Modal>
    );
}

// Entries: the group's direct entries with role and expiry, and the form for a new one. An expired entry grants nothing but stays until removed, so it is visible that it ran out.
function Entries({ id, memberships, readOnly }) {
    const { t } = useTranslation();
    const api = useGroupsApi();
    const confirm = useConfirm();
    const { relations } = useGroupsMe();
    const [member, setMember] = useState('');
    const [relation, setRelation] = useState('member');
    const [until, setUntil] = useState(null);
    // The entry whose expiry is being changed.
    const [extending, setExtending] = useState(null);

    const invalidates = [groupsKeys.detail(id), groupsKeys.effective(id), groupsKeys.history(id), groupsKeys.lists()];
    const add = useApiMutation({
        mutationFn: () => api.addMember(id, { member: asToken(member), relation, expiresAt: endOfDay(until) }),
        invalidates,
        onSuccess: () => { setMember(''); setUntil(null); },
    });
    const remove = useApiMutation({
        mutationFn: (m) => api.removeMember(id, { member: m.member, relation: m.relation }),
        invalidates,
    });
    const changeRole = useApiMutation({
        mutationFn: ({ entry, relation: next }) => api.changeRelation(id, { member: entry.member, relation: entry.relation, newRelation: next }),
        invalidates,
    });

    async function onRemove(m) {
        const ok = await confirm({
            title: t('groups.entries.removeTitle'),
            confirmLabel: t('groups.entries.removeConfirm'),
            message: t('groups.entries.removeMessage', { member: m.member, relation: relationText(t, m.relation) }),
        });
        if (ok) remove.mutate(m);
    }

    return (
        <Paper p="lg" radius="md" withBorder>
            {!readOnly && <><Group align="flex-end" gap="xs" wrap="wrap">
                <div style={{ flex: '1 1 280px' }}>
                    <PrincipalTokenAutocomplete single label={t('groups.entries.member')} placeholder={t('groups.entries.placeholder')}
                        value={member} onChange={setMember} search={api.searchPrincipals} searchKey={groupsKeys.principals()} />
                </div>
                {relations.length > 1 && (
                    <Select w={180} label={t('groups.entries.relation')} allowDeselect={false} value={relation} onChange={setRelation}
                        data={relations.map(r => ({ value: r, label: relationText(t, r) }))} />
                )}
                <DatePickerInput w={190} clearable label={t('groups.entries.until')} placeholder={t('groups.entries.noEnd')}
                    leftSection={<Calendar size={14} />} valueFormat={t('dates.pickerFormat')} minDate={new Date()}
                    value={until} onChange={(v) => setUntil(v ? dayjs(v).toDate() : null)} />
                <Button leftSection={<Plus size={16} />} disabled={!asToken(member)} loading={add.isPending} onClick={() => add.mutate()}>
                    {t('groups.entries.add')}
                </Button>
            </Group>
            <Text size="xs" c="dimmed" mt="xs" mb="md">{t('groups.entries.hint')}</Text></>}

            <Table striped highlightOnHover>
                <Table.Thead>
                    <Table.Tr>
                        <Table.Th>{t('groups.entries.member')}</Table.Th>
                        <Table.Th>{t('groups.entries.relation')}</Table.Th>
                        <Table.Th>{t('groups.entries.until')}</Table.Th>
                        <Table.Th>{t('groups.entries.since')}</Table.Th>
                        <Table.Th />
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {memberships.length === 0 && (
                        <Table.Tr><Table.Td colSpan={5}><Text size="sm" c="dimmed">{t('groups.entries.none')}</Text></Table.Td></Table.Tr>
                    )}
                    {memberships.map(m => (
                        <Table.Tr key={`${m.member}#${m.relation}`} style={m.expired ? { opacity: 0.6 } : undefined}>
                            <Table.Td><EntryToken entry={m} /></Table.Td>
                            <Table.Td>
                                {relations.length > 1 && !readOnly ? (
                                    <Select size="xs" w={170} allowDeselect={false} aria-label={t('groups.entries.relation')}
                                        value={m.relation} disabled={changeRole.isPending && changeRole.variables?.entry === m}
                                        onChange={(next) => next && next !== m.relation && changeRole.mutate({ entry: m, relation: next })}
                                        data={[...new Set([...relations, m.relation])].map(r => ({ value: r, label: relationText(t, r) }))} />
                                ) : relationText(t, m.relation)}
                            </Table.Td>
                            <Table.Td>
                                {m.expired
                                    ? <Badge color="red" variant="light">{t('groups.entries.expired', { date: formatDate(m.expires_at) })}</Badge>
                                    : (m.expires_at ? formatDate(m.expires_at) : <Text span size="sm" c="dimmed">{t('groups.entries.noEnd')}</Text>)}
                            </Table.Td>
                            <Table.Td>{m.created_at ? formatDate(m.created_at) : ''}</Table.Td>
                            <Table.Td align="right">
                                {!readOnly && <Group gap={4} justify="flex-end" wrap="nowrap">
                                    <Button size="xs" variant="subtle" leftSection={<Calendar size={14} />} onClick={() => setExtending(m)}>
                                        {t('groups.entries.changeUntil')}
                                    </Button>
                                    <Button size="xs" variant="subtle" color="red" leftSection={<Trash2 size={14} />}
                                        loading={remove.isPending && remove.variables === m} onClick={() => onRemove(m)}>
                                        {t('groups.entries.remove')}
                                    </Button>
                                </Group>}
                            </Table.Td>
                        </Table.Tr>
                    ))}
                </Table.Tbody>
            </Table>
            {extending && <ExpiryModal id={id} entry={extending} onClose={() => setExtending(null)} />}
        </Paper>
    );
}

// EntryToken: an entry, a group in it as a link to that group — whoever may look at this group may look at every group in it. An expired entry nests nothing, so it is no link.
function EntryToken({ entry }) {
    if (tokenKind(entry.member) !== 'group' || entry.expired) return <TokenText token={entry.member} />;
    const group = tokenValue(entry.member).split('#')[0];
    return (
        <Anchor component={Link} to={`/${encodeURIComponent(group)}`} underline="hover" c="inherit">
            <TokenText token={entry.member} />
        </Anchor>
    );
}

// ExpiryModal: a new end for an entry, or none. Adding an entry again is how the service sets its expiry.
function ExpiryModal({ id, entry, onClose }) {
    const { t } = useTranslation();
    const api = useGroupsApi();
    const current = entry.expires_at && !entry.expired ? new Date(entry.expires_at) : null;
    const [until, setUntil] = useState(current);
    const save = useApiMutation({
        mutationFn: () => api.addMember(id, { member: entry.member, relation: entry.relation, expiresAt: endOfDay(until) }),
        invalidates: [groupsKeys.detail(id), groupsKeys.effective(id), groupsKeys.history(id)],
        onSuccess: onClose,
    });
    return (
        <Modal opened onClose={onClose} title={t('groups.expiry.title')} centered>
            <Stack gap="sm">
                <TokenText token={entry.member} />
                <DatePickerInput clearable label={t('groups.entries.until')} placeholder={t('groups.entries.noEnd')}
                    leftSection={<Calendar size={14} />} valueFormat={t('dates.pickerFormat')} minDate={new Date()}
                    value={until} onChange={(v) => setUntil(v ? dayjs(v).toDate() : null)} />
                <Text size="xs" c="dimmed">{t('groups.expiry.hint')}</Text>
                <Group justify="flex-end" mt="md">
                    <Button variant="default" onClick={onClose}>{t('groups.cancel')}</Button>
                    <Button loading={save.isPending} onClick={() => save.mutate()}>{t('groups.edit.save')}</Button>
                </Group>
            </Stack>
        </Modal>
    );
}

// Effective: everyone the group counts in the end, sub-groups resolved.
function Effective({ id }) {
    const { t } = useTranslation();
    const api = useGroupsApi();
    const members = useQuery({ queryKey: groupsKeys.effective(id), queryFn: async () => (await api.effectiveMembers(id)) ?? [] });
    if (members.isPending) return <Loading />;
    if (members.isError) return <LoadError query={members} />;
    return (
        <Paper p="lg" radius="md" withBorder>
            <Text size="sm" c="dimmed" mb="sm">{t('groups.effective.hint', { count: members.data.length })}</Text>
            {members.data.length === 0
                ? <Text size="sm" c="dimmed">{t('groups.effective.none')}</Text>
                : (
                    <Stack gap={4}>
                        {members.data.map(token => <TokenText key={token} token={token} />)}
                    </Stack>
                )}
        </Paper>
    );
}

// Holders: who maintains the group (kind "managers") or may look at its members (kind "viewers"). Neither is being in the group, which the hint says, because the two are easy to confuse. The texts live under groups.<kind>.
function Holders({ kind, id, holders, readOnly }) {
    const { t } = useTranslation();
    const api = useGroupsApi();
    const confirm = useConfirm();
    const [input, setInput] = useState('');
    const [addHolder, removeHolder] = kind === 'viewers' ? [api.addViewer, api.removeViewer] : [api.addManager, api.removeManager];
    const invalidates = [groupsKeys.detail(id), groupsKeys.history(id), groupsKeys.lists(), groupsKeys.me()];
    const add = useApiMutation({
        mutationFn: (token) => addHolder(id, token),
        invalidates,
        onSuccess: () => setInput(''),
    });
    const remove = useApiMutation({
        mutationFn: (token) => removeHolder(id, token),
        invalidates,
    });

    async function onRemove(token) {
        const ok = await confirm({
            title: t(`groups.${kind}.removeTitle`),
            confirmLabel: t(`groups.${kind}.removeConfirm`),
            message: t(`groups.${kind}.removeMessage`, { token }),
        });
        if (ok) remove.mutate(token);
    }

    return (
        <Paper p="lg" radius="md" withBorder>
            <Alert variant="light" color="gray" mb="md">{t(`groups.${kind}.hint`)}</Alert>
            {!readOnly && <Group align="flex-end" gap="xs">
                <div style={{ flex: '1 1 280px' }}>
                    <PrincipalTokenAutocomplete single label={t(`groups.${kind}.add`)} placeholder={t('groups.managers.placeholder')}
                        value={input} onChange={setInput} search={api.searchPrincipals} searchKey={groupsKeys.principals()} />
                </div>
                <Button leftSection={<Plus size={16} />} disabled={!asToken(input)} loading={add.isPending} onClick={() => add.mutate(asToken(input))}>
                    {t('groups.managers.addButton')}
                </Button>
            </Group>}
            <Table striped mt="md">
                <Table.Tbody>
                    {holders.length === 0 && (
                        <Table.Tr><Table.Td><Text size="sm" c="dimmed">{t(`groups.${kind}.none`)}</Text></Table.Td></Table.Tr>
                    )}
                    {holders.map(m => (
                        <Table.Tr key={m.token}>
                            <Table.Td><TokenText token={m.token} /></Table.Td>
                            <Table.Td><Text size="xs" c="dimmed">{m.created_by ? t('groups.managers.addedBy', { who: m.created_by, date: formatDate(m.created_at) }) : formatDate(m.created_at)}</Text></Table.Td>
                            <Table.Td align="right">
                                {!readOnly && <Button size="xs" variant="subtle" color="red" leftSection={<Trash2 size={14} />}
                                    loading={remove.isPending && remove.variables === m.token} onClick={() => onRemove(m.token)}>
                                    {t('groups.managers.remove')}
                                </Button>}
                            </Table.Td>
                        </Table.Tr>
                    ))}
                </Table.Tbody>
            </Table>
        </Paper>
    );
}

// History: who changed what, newest first; an admin acting for somebody is named with that person.
function History({ id }) {
    const { t } = useTranslation();
    const api = useGroupsApi();
    const history = useQuery({ queryKey: groupsKeys.history(id), queryFn: async () => (await api.history(id)) ?? [] });
    if (history.isPending) return <Loading />;
    if (history.isError) return <LoadError query={history} />;
    return (
        <Paper p="lg" radius="md" withBorder>
            <Table striped>
                <Table.Thead>
                    <Table.Tr>
                        <Table.Th>{t('groups.history.at')}</Table.Th>
                        <Table.Th>{t('groups.history.who')}</Table.Th>
                        <Table.Th>{t('groups.history.what')}</Table.Th>
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {history.data.length === 0 && (
                        <Table.Tr><Table.Td colSpan={3}><Text size="sm" c="dimmed">{t('groups.history.none')}</Text></Table.Td></Table.Tr>
                    )}
                    {history.data.map(c => (
                        <Table.Tr key={c.id}>
                            <Table.Td><Text size="sm">{formatDateTime(c.at)}</Text></Table.Td>
                            <Table.Td>
                                <Text size="sm">{actorText(t, c.actor)}</Text>
                                {c.on_behalf_of && <Text size="xs" c="dimmed">{t('groups.history.onBehalf', { who: c.on_behalf_of })}</Text>}
                            </Table.Td>
                            <Table.Td><ChangeText change={c} /></Table.Td>
                        </Table.Tr>
                    ))}
                </Table.Tbody>
            </Table>
        </Paper>
    );
}

function actorText(t, actor) {
    if (actor === 'api-token') return t('groups.history.apiToken');
    if (actor === 'system') return t('groups.history.system');
    return actor;
}

// ChangeText: one history entry as a sentence. Every action has its own key, so German can order the parts its own way.
function ChangeText({ change: c }) {
    const { t } = useTranslation();
    const values = {
        member: c.member ?? '',
        relation: relationText(t, c.relation),
        date: c.expires_at ? formatDate(c.expires_at) : '',
        detail: c.detail ?? '',
        // A role change keeps the role before in detail.
        from: relationText(t, c.detail),
    };
    const key = c.action === 'member_added' && c.expires_at ? 'member_added_until' : c.action;
    return <Text size="sm">{t(`groups.history.actions.${key}`, { ...values, defaultValue: c.action })}</Text>;
}
