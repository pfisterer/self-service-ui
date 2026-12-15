import { ChevronDown, Plus } from 'lucide-react';
import { Button, Menu, Text, Tooltip } from '@mantine/core';
import { useTranslation } from 'react-i18next';

// NewProjectButton starts a new project of one kind, picked here before the dialog opens, so the dialog is about one kind from its title on: for several kinds one button "Neues Projekt" that asks for the kind in a menu, for one kind a single button. A kind no budget in reach offers stays visible but disabled, with the reason (first-time users should see that it exists). onPick(kind) gets the kind ('cloud', 'workspaces', 'llm', see NEW_PROJECT_KINDS), or null when the catalogue has no kinds to tell apart.
//
// available: the kinds a budget in reach offers; omitted = all of `kinds`.
// label: the text of the button (default "New project").
// variant: the Mantine variant of the button (default filled); "default" where another button is the main action of the page.
// choices: [{ id, label, hint, onClick, loading? }] replaces the kinds with menu entries of the caller's own (title bold, hint dimmed, as with the kinds; an entry with `loading` is disabled and puts the button into its loading state, so a second click cannot create twice), for a page where "new project" has more ways than the kinds: the entries do what they say themselves and onPick is not called. Omitted or empty = the kinds as above.
export function NewProjectButton({ kinds, available = null, onPick, size = 'sm', label = null, variant = 'filled', choices = null }) {
    const { t } = useTranslation();
    if (choices?.length > 0) {
        return (
            <Menu position="bottom-end" withinPortal>
                <Menu.Target>
                    <Button size={size} variant={variant} loading={choices.some(c => c.loading)} leftSection={<Plus size="16" />} rightSection={<ChevronDown size="14" />}>{label || t('projects.actions.newProject')}</Button>
                </Menu.Target>
                <Menu.Dropdown>
                    {choices.map(c => (
                        <Menu.Item key={c.id} onClick={c.onClick} disabled={c.loading}>
                            <Text size="sm" fw={600}>{c.label}</Text>
                            <Text size="xs" c="dimmed" maw={280}>{c.hint}</Text>
                        </Menu.Item>
                    ))}
                </Menu.Dropdown>
            </Menu>
        );
    }
    if (kinds?.length > 1) {
        return (
            <Menu position="bottom-end" withinPortal>
                <Menu.Target>
                    <Button size={size} variant={variant} leftSection={<Plus size="16" />} rightSection={<ChevronDown size="14" />}>{label || t('projects.actions.newProject')}</Button>
                </Menu.Target>
                <Menu.Dropdown>
                    {kinds.map(k => {
                        const enabled = !available || available.includes(k);
                        return (
                            <Menu.Item key={k} disabled={!enabled} onClick={() => onPick(k)}>
                                <Text size="sm" fw={600}>{t(`projects.kind.${k}Project`)}</Text>
                                <Text size="xs" c="dimmed" maw={280}>{enabled ? t(`projects.kind.${k}Hint`) : t('projects.kind.noBudget')}</Text>
                            </Menu.Item>
                        );
                    })}
                </Menu.Dropdown>
            </Menu>
        );
    }
    const enabled = !available || !kinds?.length || available.includes(kinds[0]);
    const button = (
        <Button size={size} variant={variant} leftSection={<Plus size="16" />} disabled={!enabled} onClick={() => onPick(kinds?.[0] ?? null)}>
            {label || t('projects.actions.newProject')}
        </Button>
    );
    // A disabled button fires no mouse events; the span carries the tooltip.
    return enabled ? button : <Tooltip label={t('projects.kind.noBudget')} multiline w={280}><span>{button}</span></Tooltip>;
}
